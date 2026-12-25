/**
 * Mail that was archived and goes on being read is told to Gmail only once
 * the reading is over (the head of lib/core/runner.ts says why). Until Gmail
 * has done it, it is written down here, in the site's own storage in this
 * browser: were the tab closed or loaded anew meanwhile, the key would be
 * lost. The next tab does it as soon as it sees the mail in the inbox.
 *
 * Only mail that is as it was at the key: one that got another message
 * since is in the inbox for that. And only what the first full read of the
 * inbox shows there: whatever comes back to it later has nothing to do with
 * this.
 *
 * The next tab may be opened on that very email (F5 while it is read). All
 * is as it was then: it goes on being read beside our list, has no row
 * there, z brings that back, and Gmail is told once it is left
 * (Core.readsOn). That begins the moment it is known to be the email being
 * read, and to be in the inbox as Gmail has it. Archived before that it
 * would be mail from outside the inbox, and Gmail would take it off the
 * screen. It may be up before a row of it was ever seen, on a further page
 * of Gmail's list: whether it got another message since is not known then.
 * It is out of our list all the same, and Gmail is told nothing before a
 * row has said so.
 */
import type { Core } from '../core/core';
import type { Runner } from '../core/runner';
import { aspect } from '../core/ops';
import type { ThreadId } from '../core/types';
import { fields } from './item';

export const OWED_KEY = 'tidings-owed';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Owing {
  id: ThreadId;
  /** The last message it had. */
  last: string;
}

export class Owed {
  /** What this tab has yet to see done, by its command. */
  private mine = new Map<number, Owing[]>();
  /** What an earlier tab left. */
  private left: Owing[];
  /** Of that, what goes on being read here, by its command. */
  private again = new Map<number, Owing>();
  /** All of it, as it was last written. */
  private kept: string;
  private key: string;

  /**
   * `slot`: the account's place among the signed-in ones, which share the
   * storage. `last`: the last message of a conversation, as its row says.
   * `store`: handed over as a call, because reaching for a blocked one throws.
   */
  constructor(
    private core: Core,
    private runner: Runner,
    private last: (id: ThreadId) => string | null,
    private store: () => Store | null | undefined,
    slot: string,
    /** The email the tab was opened on, on its way to its place. */
    private due: () => ThreadId | null = () => null,
  ) {
    this.key = `${OWED_KEY}:${slot}`;
    this.left = this.read();
    this.kept = JSON.stringify(this.left);
    runner.unsure = (c) => {
      const o = this.again.get(c.id);
      return !!o && this.last(o.id) !== o.last;
    };
  }

  private read(): Owing[] {
    try {
      const all: unknown = JSON.parse(this.store()?.getItem(this.key) ?? '[]');
      return Array.isArray(all) ? all.map(fields).flatMap(({ id, last }) => (typeof id === 'string' && typeof last === 'string' ? [{ id, last }] : [])) : [];
    } catch {
      return [];
    }
  }

  /** It is about to be the email being read: whatever is due to it waits for that. */
  private isRead = ({ id }: Owing): boolean => id !== this.core.view.open && (id === this.core.view.guest || id === this.due());

  /** To be called whenever anything changed. */
  look(): void {
    const { commands } = this.core;
    // (Moved by the user meanwhile, or brought back by them: that is the later word.)
    this.left = this.left.filter(({ id }) => !commands.open().some((c) => c.ids.includes(id) && aspect(c.op) === 'place'));
    for (const o of this.left.filter((o) => this.core.facts(o.id)?.inbox && !this.isRead(o))) {
      const up = o.id === this.core.view.open;
      const last = this.last(o.id);
      // (Known by its own head only: no list has shown it yet.)
      if (!this.left.includes(o) || (last === null && !up)) continue;
      this.left.splice(this.left.indexOf(o), 1);
      if (last !== null && last !== o.last) continue;
      // (Written down until Gmail has done it, as in the tab before: this one may be loaded anew as well.)
      const c = up ? this.core.readsOn() : this.core.actOn([o.id], { type: 'archive' }, 'list');
      if (c) this.mine.set(c.id, [o]);
      if (c && up) this.again.set(c.id, o);
    }
    for (const [id, o] of [...this.again]) {
      const c = commands.get(id)!;
      const last = this.last(o.id);
      if (c.state !== 'queued') this.again.delete(id);
      // Another message has come into it since: it is in the inbox for that.
      else if (last !== null && last !== o.last) this.core.withdraw(c);
    }
    for (const c of commands.open()) {
      if (this.runner.keeps(c) && !this.again.has(c.id)) this.mine.set(c.id, c.ids.flatMap((id) => ({ id, last: this.last(id) ?? '' })));
    }
    for (const id of this.mine.keys()) if (!commands.open().some((c) => c.id === id)) this.mine.delete(id);
    this.write();
  }

  /** The inbox was read from end to end: what an earlier tab left and is not in it is done, or somewhere else by now. */
  known(): void {
    this.look();
    this.left = this.left.filter(this.isRead);
    // (No row of it: it is not in the inbox any more, and nothing is left to be told.)
    for (const [id, o] of this.again) if (this.last(o.id) === null) this.core.withdraw(this.core.commands.get(id)!);
    this.write();
  }

  private write(): void {
    const now = JSON.stringify([...this.left, ...[...this.mine.values()].flat()]);
    if (now === this.kept) return;
    this.kept = now;
    try {
      if (now === '[]') this.store()?.removeItem(this.key);
      else this.store()?.setItem(this.key, now);
    } catch {
      // The storage is full or blocked: with the tab closed in the middle of the reading the mail stays in the inbox.
    }
  }
}
