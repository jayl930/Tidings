/**
 * What the user has done to mail and Gmail has not done yet is written down
 * here, from the moment of the key, in the site's own storage in this
 * browser (owedNotes.ts, a note for each tab): were the tab closed or loaded
 * anew meanwhile, the key would be lost. Our list said "archived", or "back in
 * the inbox", and the next day the mail is not so. The next tab does it, as
 * soon as it sees the mail.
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
 * What Gmail has done may be lost yet as well: it stays written down for two
 * minutes more (told.ts). And what it was given and has not shown to be done is
 * written down with the time of that, and is for the next tab as long.
 *
 * Not mail that was deleted. Done by a later tab, with nobody looking, that
 * would be the wrong kind of surprise. Nothing worse comes of its being lost
 * than that the mail is there still. (Archived first and deleted then, it is
 * archived. Taken back out of Trash is written down: lost, it would be gone
 * for good after 30 days.)
 *
 * Its last message is told by its row, and by the email itself while that is
 * up: a tab that was opened on an email of a further page of Gmail's has no row
 * of it until it is closed. A row that is there only as the tab before noted it
 * (lib/core/lastInbox.ts) says nothing of that. What the user does to such a
 * one is written down without (''), and with the newest message of the whole
 * inbox at the key instead: the numbers of messages count up with the time
 * (lib/core/clearing.ts), so a last message above that one came since, and the
 * mail is left as it is. So it is where no newest one was known either. And the
 * next tab does it within two minutes of the key only, as with what Gmail may
 * have lost (told.ts).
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
 * "The next tab" may also be one that is there already, where the user closes
 * one of two. What it knows of its mail is as old as its last read of the
 * inbox, and the other tab has changed things since: so the inbox is read
 * again first, and only that says how the mail is. And the user may have done
 * something here after what they did there: of two changes to the same thing
 * the later one counts, whatever tab it was in.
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
import { isAfter, newestOf } from '../core/clearing';
import type { Core } from '../core/core';
import type { Runner } from '../core/runner';
import { aspect, isNoop } from '../core/ops';
import { byId, INBOX, type Command, type Facts, type Op, type ThreadId } from '../core/types';
import type { OwedNotes, Owing } from './owedNotes';
import { fresh, HELD_MS, RENEW_MS, Told } from './told';

/** What an earlier tab left. `late`: it went while this one was there. `after`: what this tab knew of the mail by then (the counter's value, Mail.tick) says nothing of it. `asked`: it has no row, and its conversation is looked at by its id. */
type Left = Owing & { late?: true; after?: number; asked?: true };

/** `last`: its last message then. Not known, `newest` is that of the whole inbox. `at`: when that was. */
interface Given {
  c: Command;
  id: ThreadId;
  last: string | null;
  newest?: string;
  at: number;
  /** When Gmail was given it, on this try. */
  told?: number;
}

const thing = (id: ThreadId, op: Op): string => `${id} ${aspect(op)}`;

/**
 * Without a row of it the conversation itself is looked at. Not for an archive: it is out of the inbox. Of what Gmail
 * was told only for mail that was brought back: for all else it takes the mail as it is there, which was lost most
 * likely where the inbox still has it.
 */
/** That message was there before anything newer than `newest` came. */
const stoodThen = (last: string, newest: string | undefined): boolean => newest !== undefined && !isAfter(last, newest);

const looked = ({ op, told }: Owing): boolean => op.type !== 'archive' && (told === undefined || op.type === 'inbox');

/**
 * All that is known of such a conversation until it was looked at. (Where it is it does not say: `trash` is left open.)
 * `star`: what is to be done to its star, by whichever note. A look does not tell of that. Left to the first note of
 * several, about a label, it showed as it was to be: with no star, and that it was still to come off was forgotten.
 */
const factsOf = ({ id, unread, starred }: Owing, star: Op | undefined): Facts => ({ id, inbox: false, unread: !!unread, starred: star?.type === 'star' ? !star.on : !!starred, important: null, attachment: false, labels: [], labelColors: {}, senders: [], subject: '' });

export class Owed {
  /** What an earlier tab left. */
  private left: Left[] = [];
  /** Of that, what goes on being read here, by its command. */
  private again = new Map<number, Owing>();
  /** What was known of each conversation as its key was pressed, by the command and its id. */
  private given = new Map<string, Given>();
  /** What Gmail has made of it a moment ago. */
  private told: Told;
  /** When the user last decided each thing of each conversation in this tab. */
  private said = new Map<string, number>();
  /** The inbox was read here, or a part of it. */
  private begun = false;
  /** The time in the note is made new by this, while Gmail has something it has not shown to have made. */
  private renews: (() => void) | null = null;
  private stopped = false;

  /**
   * `last`: the last message of a conversation, as its row says, or what
   * Gmail showed of it as it was looked at. `clock`: the time of day, and
   * what is to be done a while later.
   */
  constructor(
    private core: Core,
    private runner: Pick<Runner, 'unsure' | 'lookFor' | 'refresh'>,
    private last: (id: ThreadId) => string | null,
    private notes: OwedNotes,
    private clock: { now(): number; after(ms: number, fn: () => void): () => void },
    /** The email the tab was opened on, on its way to its place. */
    private due: () => ThreadId | null = () => null,
    /** The last message of the email that is up in Gmail, as that shows it. Null: it is not up. */
    private shows: (id: ThreadId) => string | null = () => null,
  ) {
    runner.unsure = (c) => {
      const o = this.again.get(c.id);
      return !!o && !this.asItWas(o, this.last(o.id));
    };
    this.told = new Told(clock, () => this.write());
    notes.found = (all, late) => this.found(all, late);
    notes.start();
  }

  stop(): void {
    this.renews?.();
    this.renews = null;
    this.stopped = true;
    this.told.stop();
    this.notes.stop();
  }

  /** A tab that is gone left this: it is for this one to do. */
  private found(all: readonly Owing[], late: boolean): void {
    const after = late && this.begun ? this.core.mail.tick() : undefined;
    for (const o of all) {
      if (!o.last && this.clock.now() - o.at > HELD_MS) continue;
      const same = this.left.find((x) => thing(x.id, x.op) === thing(o.id, o.op));
      if (same && same.at > o.at) continue;
      if (same) this.left.splice(this.left.indexOf(same), 1);
      this.left.push(after === undefined ? o : { ...o, late: true, after });
    }
    this.look();
    if (after !== undefined && this.left.length) this.runner.refresh();
  }

  /** No other message has come into it since the key, by what its last one is now. */
  private asItWas(o: Owing, last: string | null): boolean {
    // (Which one that was then is not known, but this one was there already: it is this one from here on.)
    if (!o.last && last !== null && stoodThen(last, o.newest)) o.last = last;
    return last === o.last;
  }

  /** It is about to be the email being read: whatever is due to it waits for that. */
  private isRead = ({ id }: Owing): boolean => id !== this.core.view.open && (id === this.core.view.guest || id === this.due());

  /** To be called whenever anything changed. */
  look(): void {
    const { commands } = this.core;
    this.hear();
    // (Changed by the user meanwhile, or changed back by them: that is the later word.)
    this.left = this.left.filter(({ id, op, at }) => (this.said.get(thing(id, op)) ?? -1) < at);
    // (Told so long ago, it is not made again: told.ts.)
    this.left = this.left.filter((o) => fresh(o, this.clock.now()));
    for (const o of [...this.left]) {
      // (What is made here has this run once more, from within.)
      if (!this.left.includes(o) || !this.tells(o)) continue;
      this.left.splice(this.left.indexOf(o), 1);
      const last = this.last(o.id);
      if (last === null || this.asItWas(o, last)) this.make(o);
    }
    // (With an email up the inbox is not read any further: what is looked at by its id can be, in a quiet moment. Whatever page that email is on: after F5 one of a further page has no row.)
    if (this.core.view.open !== null) for (const o of [...this.left]) if (looked(o) && !this.isRead(o) && o.id !== this.core.view.open && !this.core.facts(o.id)) this.ask(o);
    for (const [id, o] of [...this.again]) {
      const c = commands.get(id)!;
      const last = this.last(o.id);
      if (c.state !== 'queued') this.again.delete(id);
      // Another message has come into it since: it is in the inbox for that.
      else if (last !== null && !this.asItWas(o, last)) this.core.withdraw(c);
    }
    this.write();
  }

  /** The user has given commands since: when that was, and what the mail was then. And Gmail has made some of them. */
  private hear(): void {
    const given: typeof this.given = new Map();
    for (const [key, g] of this.given) if (g.c.proven.includes(g.id)) this.given.delete(key), this.made(g);
    for (const c of this.core.commands.open())
      for (const id of c.ids) {
        if (c.proven.includes(id)) continue;
        const key = `${c.id} ${id}`;
        const had = this.given.get(key);
        const g = had ?? this.atKey(c, id);
        // (Not known at the key, its row says it as soon as it has one, unless that came since.)
        const last = g.last ? null : this.last(id);
        if (last !== null && stoodThen(last, g.newest)) g.last = last;
        // (Refused, or to be tried again: Gmail has not made it, and it waits as it did before.)
        if (!c.told || c.later.includes(id)) delete g.told;
        // (As long as this tab is there it sees for itself what becomes of it: the time counts from when it was last here, told.ts.)
        else if (g.told === undefined || this.clock.now() - g.told >= RENEW_MS) g.told = this.clock.now();
        given.set(key, g);
        // (What this tab does of itself is no word of the user's.)
        if (!had && !c.mends) this.said.set(thing(id, c.op), g.at);
      }
    this.given = given;
  }

  private atKey(c: Command, id: ThreadId): Given {
    const last = this.last(id) ?? this.shows(id);
    const newest = last === null ? newestOf(this.core.rows(INBOX), this.last) : null;
    return { c, id, last, at: this.clock.now(), ...(newest === null ? {} : { newest }) };
  }

  /** Gmail shows that it made that change. */
  private made({ c, id, last, newest, at }: Given): void {
    if (c.mends) return;
    // (What the user did with Gmail itself is not ours to do again, but it is the later word. So is that they deleted it.)
    if (c.hand !== undefined || c.op.type === 'trash') return this.told.drop(thing(id, c.op));
    const f = this.core.facts(id);
    this.told.add(thing(id, c.op), { id, last: last ?? '', newest, op: c.op, at, unread: !!f?.unread, starred: !!f?.starred });
  }

  /** It is known how that conversation is, and with it whether this is still to be done. */
  private tells(o: Left): boolean {
    const f = this.core.facts(o.id);
    if (!f || this.isRead(o) || o.after !== undefined) return false;
    // (What the user did here before that comes first.)
    if (this.core.commands.open().some((c) => c.ids.includes(o.id) && aspect(c.op) === aspect(o.op))) return false;
    const up = o.id === this.core.view.open;
    // (Known by its own head only: no list has shown it yet.)
    if (o.op.type === 'archive') return f.inbox && (up || this.last(o.id) !== null);
    // (An email the user has up is read. That goes for one that was to be unread, too.)
    if (up && o.op.type === 'read') return true;
    if (o.asked) return f.trash !== undefined;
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
      if (c) this.given.set(`${c.id} ${id}`, { c, id, last: o.last, newest: o.newest, at: o.at });
      if (c) this.said.set(thing(id, op), o.at);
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
      // (Nor does anybody wait for it in this tab.)
      if (c && o.unseen) c.unseen = true;
      return c;
    });
  }

  /** An earlier tab took it out of the inbox, and what has become of that is not known yet. */
  takes(id: ThreadId): boolean {
    return this.left.some((o) => o.id === id && (o.op.type === 'archive' || o.op.type === 'trash'));
  }

  /** The inbox was read, as it was at `stamp`. `complete`: from end to end. */
  read(stamp: number, complete: boolean): void {
    this.begun = true;
    for (const o of this.left) if (o.after !== undefined && stamp > o.after) delete o.after;
    if (complete) this.known();
    else this.look();
  }

  /** It was read from end to end: what an earlier tab archived and is not in it is done, or somewhere else by now. */
  known(): void {
    this.look();
    for (const o of [...this.left]) if (this.left.includes(o) && !this.isRead(o) && o.after === undefined) this.ask(o);
    // (No row of it: it is not in the inbox any more, and nothing is left to be told.)
    for (const [id, o] of this.again) if (this.last(o.id) === null) this.core.withdraw(this.core.commands.get(id)!);
    this.write();
  }

  /** It has no row: only a look at the conversation itself tells more. */
  private ask(o: Left): void {
    const { core, left } = this;
    if (!looked(o)) return void left.splice(left.indexOf(o), 1);
    if (o.asked || core.facts(o.id)?.inbox) return;
    // (One look tells of all that is due to it.)
    for (const x of left) if (x.id === o.id) x.asked = true;
    // (The look is newer than all that was known.)
    delete o.after;
    // (That it was unread is known before Gmail has it up, and marks it as read by that.)
    const f = core.facts(o.id);
    if (!f) core.loaded(byId([o.id]), core.mail.tick(), [factsOf(o, left.find((x) => x.id === o.id && x.op.type === 'star')?.op)], false);
    // (And that it was read in the other tab, which this one may not have heard of: it would make it unread again. Where it is now the look says.)
    else if (o.late && !core.commands.open().some((c) => c.ids.includes(o.id))) core.each(INBOX, core.mail.tick(), [{ ...f, unread: !!o.unread, trash: undefined }]);
    this.runner.lookFor(o.id, () => {
      this.left = this.left.filter((x) => x.id !== o.id);
      this.write();
    });
  }

  /** What the user did in this tab and Gmail has not done yet: the last word on each thing of each conversation. */
  private mine(): Owing[] {
    const { commands } = this.core;
    const all = new Map<string, Owing>();
    this.hear();
    for (const c of commands.open()) {
      const still = new Set(commands.targets(c));
      for (const id of c.ids) {
        if (c.proven.includes(id)) continue;
        const it = thing(id, c.op);
        const was = all.get(it);
        // (Nothing is left to do for it, unless Gmail makes the change before it first.)
        if (!was && !still.has(id)) continue;
        all.delete(it);
        // (What the user did with Gmail itself Gmail has. And what only its own Undo takes back no later tab can.)
        if (c.hand !== undefined || commands.lone(c)) continue;
        if (c.op.type === 'trash') {
          if (was?.op.type === 'archive') all.set(it, was);
          continue;
        }
        const f = this.core.facts(id);
        const { last, newest, at, told } = this.given.get(`${c.id} ${id}`)!;
        all.set(it, { id, last: last ?? '', newest, op: c.op, at, unread: !!f?.unread, starred: !!f?.starred, ...(told === undefined ? {} : { given: told }), ...(c.unseen ? { unseen: true } : {}) });
      }
    }
    return [...all.values()];
  }

  private write(): void {
    const { commands } = this.core;
    /** What the user has decided anew since, and Gmail has not made yet. */
    const anew = new Set(commands.open().flatMap((c) => (c.mends ? [] : c.ids.filter((id) => !c.proven.includes(id)).map((id) => thing(id, c.op)))));
    const told = this.told.now(
      (it) => !anew.has(it),
      // (Somebody has, elsewhere, or by opening the mail: it is not that way any more, and nothing here has made it so.)
      ({ id, op }) => {
        const f = this.core.facts(id);
        return !!f && !anew.has(thing(id, op)) && !isNoop(op, f);
      },
    );
    this.notes.write([...told, ...this.left, ...this.mine()]);
    // (Nothing may happen here for minutes, and the note has to say all the same that this tab is still there.)
    if (this.renews || this.stopped || ![...this.given.values()].some((g) => g.told !== undefined)) return;
    this.renews = this.clock.after(RENEW_MS, () => {
      this.renews = null;
      this.write();
    });
  }
}
