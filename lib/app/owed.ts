/**
 * What the user has done to mail and Gmail has not done yet is written down
 * here, from the moment of the key, in the site's own storage in this
 * browser: were the tab closed or loaded anew meanwhile, the key would be
 * lost. Our list said "archived", or "back in the inbox", and the next day
 * the mail is not so. The next tab does it, as soon as it sees the mail.
 *
 * Gmail is told of most of it within a second. It waits longer while an email
 * is up that stays: for what is not at hand Gmail has to leave that (the head
 * of lib/core/runner.ts).
 *
 * What is written: mail archived, brought back to the inbox, marked read or
 * unread, a star, a label, each for one conversation, with its last message.
 * Of several changes to the same thing only the last. Mail that was opened
 * behind our list and is to be unread again counts as well.
 *
 * Not mail that was deleted. Done by a later tab, with nobody looking, that
 * would be the wrong kind of surprise. Nothing worse comes of its being lost
 * than that the mail is there still. (Archived first and deleted then, it is
 * archived. Taken back out of Trash is written down: lost, it would be gone
 * for good after 30 days.)
 *
 * What the next tab makes of it:
 * - Only mail that is as it was at the key: another message since, and it is
 *   left as it is. So is what the user does to that same thing here first, and
 *   what is that way already: both are the later word.
 * - What its rows show it does with the first of them, so our list is as it was
 *   left from its first row on.
 * - Archived is only what the first full read of the inbox shows there:
 *   whatever comes back to it later has nothing to do with this.
 * - Mail that this read does not show in the inbox (that is what "brought back"
 *   is about, mostly) has no row to tell anything by. It is looked at by its
 *   id first. In Trash by now it is left there, unless it was to be taken out
 *   of that; where a new message shows in it, it is left too.
 * - z is about what the user did in this tab, not about this. But for the email
 *   that goes on being read here: what is under the user's eyes z brings back,
 *   once nothing newer is left for it.
 *
 * An email that was archived and goes on being read: the next tab may be opened
 * on that very email (F5 while it is read). All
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
import { byId, type Command, type Facts, type Op, type ThreadId } from '../core/types';
import { fields } from './item';

export const OWED_KEY = 'tidings-owed';
/** So many at most are written down, the newest. */
export const MAX_OWED = 500;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Owing {
  id: ThreadId;
  /** The last message it had. */
  last: string;
  op: Op;
  /** How it showed besides: nothing tells of it where it has no row. */
  unread?: boolean;
  starred?: boolean;
}

/**
 * As it is written. An archive has the form it always had (`id`, `last`). Any
 * other has its message under another name: a version of this that knows
 * nothing but archives takes it for nothing, and not for one of them.
 */
const written = ({ id, last, op, unread, starred }: Owing): object => (op.type === 'archive' ? { id, last } : { id, msg: last, op, unread, starred });

/** A change that a note may ask for. Null: anything else. */
function opOf(v: unknown): Op | null {
  const { type, from, label, on } = fields(v);
  if (type === 'inbox' && (from === 'archive' || from === 'trash')) return { type, from };
  if (typeof on !== 'boolean') return null;
  if (type === 'label' && typeof label === 'string' && label) return { type, label, on };
  return type === 'read' || type === 'star' ? { type, on } : null;
}

function readOne(v: unknown): Owing[] {
  const { id, last, msg, op, unread, starred } = fields(v);
  if (typeof id !== 'string') return [];
  if (typeof last === 'string') return [{ id, last, op: { type: 'archive' } }];
  const is = opOf(op);
  return is && typeof msg === 'string' ? [{ id, last: msg, op: is, unread: unread === true, starred: starred === true }] : [];
}

/** All that is known of such a conversation until it was looked at. (Where it is it does not say: `trash` is left open.) */
const factsOf = ({ id, op, unread, starred }: Owing): Facts => ({ id, inbox: false, unread: !!unread, starred: op.type === 'star' ? !op.on : !!starred, important: null, attachment: false, labels: [], labelColors: {}, senders: [], subject: '' });

export class Owed {
  /** What an earlier tab left. */
  private left: Owing[];
  /** Those of it that have no row, and are looked at by their ids. */
  private asked = new Set<ThreadId>();
  /** Of that, what goes on being read here, by its command. */
  private again = new Map<number, Owing>();
  /** The last message each conversation had as its key was pressed, by the command and its id. */
  private lasts = new Map<string, string>();
  /** All of it, as it was last written. */
  private kept: string;
  private key: string;

  /**
   * `slot`: the account's place among the signed-in ones, which share the
   * storage. `last`: the last message of a conversation, as its row says, or
   * what Gmail showed of it as it was looked at.
   * `store`: handed over as a call, because reaching for a blocked one throws.
   */
  constructor(
    private core: Core,
    private runner: Pick<Runner, 'unsure' | 'lookFor'>,
    private last: (id: ThreadId) => string | null,
    private store: () => Store | null | undefined,
    slot: string,
    /** The email the tab was opened on, on its way to its place. */
    private due: () => ThreadId | null = () => null,
  ) {
    this.key = `${OWED_KEY}:${slot}`;
    this.left = this.read();
    this.kept = JSON.stringify(this.left.map(written));
    runner.unsure = (c) => {
      const o = this.again.get(c.id);
      return !!o && this.last(o.id) !== o.last;
    };
  }

  private read(): Owing[] {
    try {
      const all: unknown = JSON.parse(this.store()?.getItem(this.key) ?? '[]');
      return Array.isArray(all) ? all.flatMap(readOne) : [];
    } catch {
      return [];
    }
  }

  /** It is about to be the email being read: whatever is due to it waits for that. */
  private isRead = ({ id }: Owing): boolean => id !== this.core.view.open && (id === this.core.view.guest || id === this.due());

  /** To be called whenever anything changed. */
  look(): void {
    const { commands } = this.core;
    // (Changed by the user meanwhile, or changed back by them: that is the later word.)
    this.left = this.left.filter(({ id, op }) => !commands.open().some((c) => c.ids.includes(id) && aspect(c.op) === aspect(op)));
    for (const o of [...this.left]) {
      // (What is made here has this run once more, from within.)
      if (!this.left.includes(o) || !this.tells(o)) continue;
      this.left.splice(this.left.indexOf(o), 1);
      const last = this.last(o.id);
      if (last === null || last === o.last) this.make(o);
    }
    // (With an email up the inbox is not read: what is looked at by its id can be, in a quiet moment.)
    if (this.core.view.open !== null && this.last(this.core.view.open) !== null) for (const o of [...this.left]) if (o.op.type !== 'archive' && !this.isRead(o) && o.id !== this.core.view.open && !this.core.facts(o.id)) this.ask(o);
    for (const [id, o] of [...this.again]) {
      const c = commands.get(id)!;
      const last = this.last(o.id);
      if (c.state !== 'queued') this.again.delete(id);
      // Another message has come into it since: it is in the inbox for that.
      else if (last !== null && last !== o.last) this.core.withdraw(c);
    }
    this.write();
  }

  /** It is known how that conversation is, and with it whether this is still to be done. */
  private tells(o: Owing): boolean {
    const f = this.core.facts(o.id);
    if (!f || this.isRead(o)) return false;
    const up = o.id === this.core.view.open;
    // (Known by its own head only: no list has shown it yet.)
    if (o.op.type === 'archive') return f.inbox && (up || this.last(o.id) !== null);
    // (An email the user has up is read. That goes for one that was to be unread, too.)
    if (up && o.op.type === 'read') return true;
    if (this.asked.has(o.id)) return f.trash !== undefined;
    return this.last(o.id) !== null && (f.inbox || o.op.type !== 'inbox');
  }

  private make(o: Owing): void {
    const { core } = this;
    const { id, op } = o;
    const up = id === core.view.open;
    const f = core.facts(id)!;
    if (up && op.type === 'read') return;
    // (Deleted since, or not in Trash any more: that was somebody's word as well.)
    if (op.type === 'inbox' && !f.inbox && !!f.trash !== (op.from === 'trash')) return;
    const { commands } = core;
    const known = (c: Command | null): Command | null => {
      if (c) this.lasts.set(`${c.id} ${id}`, o.last);
      return c;
    };
    if (op.type === 'archive' && up) {
      const c = known(core.readsOn());
      if (!c) return;
      commands.undermost(c);
      this.again.set(c.id, o);
      return;
    }
    core.actOn([id], op, 'list', false, () => {
      const c = known(commands.add(op, [id]));
      if (c) commands.forget(c);
      return c;
    });
  }

  /** The inbox was read from end to end: what an earlier tab archived and is not in it is done, or somewhere else by now. */
  known(): void {
    this.look();
    for (const o of [...this.left]) if (this.left.includes(o) && !this.isRead(o)) this.ask(o);
    // (No row of it: it is not in the inbox any more, and nothing is left to be told.)
    for (const [id, o] of this.again) if (this.last(o.id) === null) this.core.withdraw(this.core.commands.get(id)!);
    this.write();
  }

  /** It has no row: only a look at the conversation itself tells more. */
  private ask(o: Owing): void {
    const { core, left } = this;
    if (o.op.type === 'archive') return void left.splice(left.indexOf(o), 1);
    if (this.asked.has(o.id) || core.facts(o.id)?.inbox) return;
    this.asked.add(o.id);
    // (That it was unread is known before Gmail has it up, and marks it as read by that.)
    if (!core.mail.has(o.id)) core.loaded(byId([o.id]), core.mail.tick(), [factsOf(o)], false);
    this.runner.lookFor(o.id, () => {
      this.left = this.left.filter((x) => x.id !== o.id);
      this.write();
    });
  }

  /** What the user did in this tab and Gmail has not done yet: the last word on each thing of each conversation. */
  private mine(): Owing[] {
    const { commands } = this.core;
    const all = new Map<string, Owing>();
    const lasts = new Map<string, string>();
    for (const c of commands.open()) {
      const still = new Set(commands.targets(c));
      for (const id of c.ids) {
        const at = `${c.id} ${id}`;
        const last = this.lasts.get(at) ?? this.last(id);
        if (last !== null) lasts.set(at, last);
        if (c.proven.includes(id)) continue;
        const thing = `${id} ${aspect(c.op)}`;
        const was = all.get(thing);
        // (Nothing is left to do for it, unless Gmail makes the change before it first.)
        if (!was && !still.has(id)) continue;
        all.delete(thing);
        // (What the user did with Gmail itself Gmail has. And what only its own Undo takes back no later tab can.)
        if (c.hand !== undefined || commands.lone(c)) continue;
        if (c.op.type === 'trash') {
          if (was?.op.type === 'archive') all.set(thing, was);
          continue;
        }
        const f = this.core.facts(id);
        all.set(thing, { id, last: last ?? '', op: c.op, unread: !!f?.unread, starred: !!f?.starred });
      }
    }
    this.lasts = lasts;
    return [...all.values()];
  }

  private write(): void {
    const now = JSON.stringify([...this.left, ...this.mine()].slice(-MAX_OWED).map(written));
    if (now === this.kept) return;
    this.kept = now;
    try {
      if (now === '[]') this.store()?.removeItem(this.key);
      else this.store()?.setItem(this.key, now);
    } catch {
      // The storage is full or blocked: what Gmail was not told of is lost with the tab.
    }
  }
}
