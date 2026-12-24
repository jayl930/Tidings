/**
 * Keeps Gmail in step with the core: tells it the queued commands one at a
 * time, asks for the reads that prove them, and has Gmail's reader show the
 * email being read. It never waits: it looks at how things stand, makes at
 * most one request, and looks again when something comes back.
 */
import type { Core } from './core';
import type { Port, PortEvent } from './port';
import { byId, INBOX, type Command, type ListKey, type ThreadId } from './types';

export class Runner {
  /** A request is with Gmail. */
  private busy = false;
  /** That request is Gmail's own Undo. */
  private viaUndo = false;
  /** The conversation Gmail's reader shows. */
  private shows: ThreadId | null = null;
  /** The conversation the reader was last asked to show. */
  private opening: ThreadId | null = null;
  /** The inbox has to be read to settle a command. */
  private verify = false;
  /** The inbox is to be read again when Gmail is free. */
  private fresh = false;
  /** Conversations the inbox could not speak for: they are to be looked at themselves. */
  private look: ThreadId[] = [];
  /** The conversations being looked at. */
  private looking: ThreadId[] = [];
  /** Commands Gmail's own Undo was refused for: they go by id. */
  private byId = new Set<number>();
  private pumping = false;
  private again = false;

  constructor(
    private core: Core,
    private port: Port,
  ) {
    core.watch(() => this.pump());
  }

  /** Read the whole inbox again (at the start, on Refresh, when Gmail's unread count moved, back on the tab). */
  refresh(): void {
    this.fresh = true;
    this.pump();
  }

  /**
   * The conversation Gmail's reader shows. The screen shows Gmail's reader
   * only while this is the email being read, never another one.
   */
  showing(): ThreadId | null {
    return this.shows;
  }

  /** Nothing is with Gmail and nothing waits to go. */
  idle(): boolean {
    const { commands, view } = this.core;
    if (this.busy || commands.open().length || this.verify || this.fresh || this.look.length) return false;
    return this.shows === view.open;
  }

  /** What Gmail says. */
  handle(ev: PortEvent): void {
    const cs = this.core.commands;
    if (ev.type === 'page') return this.core.observed(ev.list, ev.stamp, ev.rows, ev.complete);
    if (ev.type === 'news') return this.core.news(ev.list, ev.rows);
    if (ev.type === 'rows') {
      if (!ev.asked) return this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete);
      this.busy = false;
      const looked = this.looking;
      this.looking = [];
      this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete, true);
      // What the inbox cannot show (the labels of mail that is no longer in it) is looked at next.
      if (ev.list === INBOX) this.look = cs.unproven();
      return this.core.update(() => {
        // A fresh read was what the commands Gmail could not be told were waiting for.
        cs.recheck();
        if (looked.length) cs.distrust(looked);
      });
    }
    if (ev.type === 'stale') return this.refresh();
    if (ev.type === 'gone') return this.core.left(ev.ids);
    if (ev.type === 'left') {
      this.shows = null;
      return this.core.close();
    }
    if (ev.type === 'opened') {
      this.shows = ev.id;
      let failed = false;
      if (ev.asked) {
        this.busy = false;
        const wanted = this.opening;
        this.opening = null;
        failed = wanted !== null && ev.id !== wanted && this.core.view.open === wanted;
      }
      // Gmail marks the email it shows as read, by itself.
      if (ev.id !== null) this.core.mail.byGmail(ev.id, { type: 'read', on: true });
      // Gmail could not show it: the reader closes, it never shows another email in its place.
      return failed ? this.core.close() : this.core.update(() => {});
    }
    const c = cs.get(ev.cmd);
    if (!c) return;
    switch (ev.type) {
      case 'told':
        if (c.state !== 'running') return;
        this.busy = false;
        return this.core.update(() => cs.told(c));
      case 'refused':
        if (c.state !== 'running') return;
        this.busy = false;
        if (this.viaUndo) {
          // Gmail's Undo is not surely for that command any more: the opposite change goes by id.
          this.byId.add(c.id);
          return this.core.update(() => cs.unstart(c));
        }
        this.verify = true;
        return this.core.update(() => cs.check(c));
      case 'acked':
        return this.core.update(() => cs.acked(c));
      case 'silent':
        if (c.state !== 'sent') return;
        this.verify = true;
        return this.core.update(() => cs.check(c));
    }
  }

  private pump(): void {
    if (this.pumping) {
      this.again = true;
      return;
    }
    this.pumping = true;
    try {
      do {
        this.again = false;
        this.step();
      } while (this.again);
    } finally {
      this.pumping = false;
    }
  }

  /** At most one request to Gmail. */
  private step(): void {
    if (this.busy) return;
    const { commands, mail, view } = this.core;
    // Gmail shows the email being read: nothing may load another page under it.
    const reading = view.open !== null && this.shows === view.open;
    const next = commands.next((c, ids) => !reading || this.gmailUndo(c, ids) || this.port.near(ids));
    if (next) return this.tell(...next);
    // Between two emails Gmail is free: what waits for a look at the inbox gets it before the next one opens.
    if (!reading && this.verify) return this.read(INBOX);
    if (!reading && this.look.length) {
      this.looking = this.look;
      this.look = [];
      return this.read(byId(this.looking));
    }
    if (this.shows !== view.open) return this.open(view.open);
    if (!reading && this.fresh) this.read(INBOX);
  }

  private tell(c: Command, ids: ThreadId[]): void {
    const { commands, mail } = this.core;
    if (!ids.length) return this.core.update(() => commands.skip(c));
    this.busy = true;
    this.viaUndo = this.gmailUndo(c, ids);
    this.core.update(() => commands.start(c, ids));
    if (this.viaUndo) this.port.undo(c.id, c.undoes!);
    else this.port.act(c.id, c.op, ids, mail.tick());
  }

  /**
   * Gmail's own Undo takes back its last action whole. It is the way only
   * when that is exactly what is asked: the command taken back is the last
   * one Gmail was told, and it was about these conversations. Whether Gmail
   * offers its Undo for it is the port's to know: it presses the Undo, waits
   * for it while Gmail's notice may still be on its way (z is often pressed
   * before that is up), or refuses, and the change then goes by id.
   */
  private gmailUndo(c: Command, ids: readonly ThreadId[]): boolean {
    const { commands } = this.core;
    const of = c.undoes === undefined ? undefined : commands.get(c.undoes);
    return !!of && commands.lastTold === of.id && !this.byId.has(c.id) && sameIds(ids, of.asked);
  }

  private open(id: ThreadId | null): void {
    this.busy = true;
    this.opening = id;
    if (id === null) this.port.close();
    else this.port.open(id);
  }

  private read(list: ListKey): void {
    this.busy = true;
    if (list === INBOX) this.verify = this.fresh = false;
    this.port.read(list, this.core.mail.tick());
  }
}

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));
