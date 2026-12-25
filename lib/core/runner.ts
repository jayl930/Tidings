/**
 * Keeps Gmail in step with the core: tells it the queued commands one at a
 * time, asks for the reads that prove them, and has Gmail's reader show the
 * email being read. It never waits: it looks at how things stand, makes at
 * most one request, and looks again when something comes back.
 *
 * Who goes first. What is at hand in what Gmail shows costs nothing, and
 * goes at any time. While an email is being read nothing else goes. While
 * one is being opened, rows Gmail kept still go before it (0.1-0.4s), and
 * so does a change by id to that very email: up in Gmail's reader, it could
 * not be made any more. Every other change by id, and every look by id,
 * takes a second or more and waits until the email is closed. Such a change
 * goes one conversation at a time, so a key that opens an email waits for
 * one of them at most.
 *
 * An email the user opened by one of Gmail's own ways ('entered') counts as
 * one that is being read, whether or not it is in the inbox: nothing goes
 * that would take it off the screen, and it is never asked for again once
 * it is gone.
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
  /** The one being looked at. */
  private looking: ThreadId | null = null;
  /** Those looked at since the inbox was last read, and those of them that did not come up at first. */
  private looked = new Set<ThreadId>();
  private missed = new Set<ThreadId>();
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
    const { commands } = this.core;
    if (this.busy || commands.open().length || this.verify || this.fresh || this.look.length) return false;
    return this.shows === this.up;
  }

  /** The email that is to be up in Gmail's reader: the one being read, or one the user opened in Gmail's own way. */
  private get up(): ThreadId | null {
    return this.core.view.open ?? this.core.view.guest;
  }

  /** What Gmail says. */
  handle(ev: PortEvent): void {
    const cs = this.core.commands;
    if (ev.type === 'page') return this.core.observed(ev.list, ev.stamp, ev.rows, ev.complete);
    if (ev.type === 'news') return this.core.news(ev.list, ev.rows);
    if (ev.type === 'rows') {
      if (!ev.asked) return this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete);
      this.busy = false;
      const at = this.looking;
      this.looking = null;
      if (at !== null) this.sawOne(at, ev.rows.length > 0);
      this.core.loaded(ev.list, ev.stamp, ev.rows, ev.complete, true);
      if (ev.list === INBOX) {
        // What the inbox cannot show (the labels of mail that is no longer in it) is looked at next, one conversation at a time.
        this.look = cs.unproven();
        this.looked.clear();
        this.missed.clear();
      }
      return this.core.update(() => {
        // A fresh read was what the commands Gmail could not be told were waiting for.
        cs.recheck([...this.looked]);
        cs.distrust([...this.looked], ev.list === INBOX && ev.complete);
      });
    }
    if (ev.type === 'stale') return this.refresh();
    if (ev.type === 'gone') return this.core.left(ev.ids);
    if (ev.type === 'left') {
      this.shows = null;
      return this.core.close();
    }
    if (ev.type === 'entered') {
      this.shows = ev.id;
      cs.reads(ev.id);
      this.core.mail.byGmail(ev.id, { type: 'read', on: true });
      return this.core.entered(ev.id);
    }
    if (ev.type === 'opened') {
      this.shows = ev.id;
      // Gmail left an email that only Gmail had on show: that is over, nobody here asked for it.
      let failed = this.core.view.guest !== null && this.core.view.guest !== ev.id;
      if (ev.asked) {
        this.busy = false;
        const wanted = this.opening;
        this.opening = null;
        failed ||= wanted !== null && ev.id !== wanted && this.core.view.open === wanted;
      }
      // Gmail marks the email it shows as read, by itself.
      if (ev.id !== null) {
        cs.reads(ev.id);
        this.core.mail.byGmail(ev.id, { type: 'read', on: true });
      }
      // Gmail could not show it: the reader closes, it never shows another email in its place.
      return failed ? this.core.close() : this.core.update(() => {});
    }
    if (ev.type === 'peeked') return this.core.update(() => cs.peeked(ev.id));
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
        return this.core.update(() => {
          if (!cs.refused(c)) this.verify = true;
        });
      case 'acked':
        return this.core.update(() => cs.acked(c));
      case 'silent':
        if (c.state !== 'sent') return;
        this.verify = true;
        return this.core.update(() => cs.check(c));
    }
  }

  /** A look at one conversation is over. Where it did not come up it is looked at once more, and then left at that. */
  private sawOne(id: ThreadId, up: boolean): void {
    if (up || this.missed.has(id)) this.looked.add(id);
    else {
      this.missed.add(id);
      this.look.push(id);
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
    const { commands } = this.core;
    const { up } = this;
    // (Also in the middle of a request: until this is in the queue the mail shows as read.)
    if (commands.owes()) return this.core.update(() => commands.mend());
    if (this.busy) return;
    // Gmail shows the email being read: nothing may load another page under it.
    const reading = up !== null && this.shows === up;
    const next = commands.next((c, ids) => this.part(c, ids, reading));
    if (next) return this.tell(...next);
    // Between two emails Gmail is free: what waits for a look at the inbox gets it before the next one opens.
    if (!reading && this.verify) return this.read(INBOX);
    if (this.shows !== up) return this.open(up);
    if (reading) return;
    if (this.look.length) {
      this.looking = this.look.shift()!;
      return this.read(byId([this.looking]));
    }
    if (this.fresh) this.read(INBOX);
  }

  /** Those of `ids` Gmail can be told about right now, in one go. None: the command has to wait. (The order is told at the top of this file.) */
  private part(c: Command, ids: ThreadId[], reading: boolean): ThreadId[] {
    const open = this.up;
    const opening = open !== null && !reading;
    // What only puts right what was done behind our list never stands between a key and its email.
    if (c.mends && opening) return [];
    if (this.gmailUndo(c, ids) || this.port.near(ids)) return ids;
    if (reading) return [];
    const kept = this.port.kept(ids);
    if (kept.length) return kept;
    if (!opening) return ids.slice(0, 1);
    return ids.includes(open) ? [open] : [];
  }

  private tell(c: Command, ids: ThreadId[], later: ThreadId[]): void {
    const { commands, mail } = this.core;
    if (!ids.length) return this.core.update(() => commands.skip(c));
    this.busy = true;
    this.viaUndo = this.gmailUndo(c, ids);
    this.core.update(() => commands.start(c, ids, later));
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
