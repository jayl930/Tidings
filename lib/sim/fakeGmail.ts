/**
 * A model of Gmail, as much of it as the core can see: a mailbox, the one
 * list Gmail has on show, its reader, and Gmail's habits. The list is the
 * first page of the inbox: Gmail keeps that one, and comes back to it after
 * whatever was on show in its place (live 2026-12-23: only the first page's
 * list is kept). Each habit found on the
 * real thing is a rule here, so every random run meets all of them, mixed
 * and with random timing. A new habit seen live is added here, once.
 *
 * It speaks the same Port as the engine. Times are those measured on real
 * Gmail (2026-12): a list loads in 0.5-1.3s, a further page of the inbox in
 * 1-1.7s, a search in 1.2-2.3s (its first page is all that is read of it),
 * an email opens by its id in 0.15-0.7s. After an action the row
 * leaves the inbox's list in 0.05-0.3s and Gmail's notice with Undo comes
 * in 0.1-0.4s (live 2026-12-23); both have been seen to take a second or
 * more in other lists, and a row has been seen to stay.
 *
 * A conversation that is no row of the first page is opened by its id
 * behind our list, for a change or for a look (live 2026-12-24): that
 * takes 0.5-1.3s here, shows it wherever it is, and marks it as read. Of
 * that the user knows nothing (`quietly`): the mailbox has to have it
 * unread again in the end, or the user has to have read it.
 *
 * Two habits are the engine's. It refuses a change that one of its
 * conversations has no button for, as it is that way in Gmail already
 * (lib/engine/act/row.ts and several.ts; label.ts also by the id). And a read of the inbox that was
 * asked for may come out incomplete, and is made again (lib/engine/scan.ts,
 * and `idle` in gmailPort.ts). What the core hears then:
 * - 'rows' for that read, `asked` and not `complete`, with what there is.
 *   No rows: Gmail did not come back with its list, so the list it keeps is
 *   as old as before. Else its first page is fresh, and the rows are those
 *   of the pages gone through; or all of them, where only Gmail's count did
 *   not agree with them.
 * - Later, 'stale': 5s after the first such read in a row, 10s after the
 *   second, 20s after the third; or as soon as Gmail is back on its list,
 *   where it had only been taken somewhere else. It is said only while
 *   Gmail's list is on show and no request is with Gmail, and not at all
 *   once another read was asked for meanwhile.
 * The engine leaves it at that after three times in a row, until the next
 * Refresh, and an inbox of more pages than it goes through never comes out
 * whole. Not here: the fourth read in a row is whole, so that a run can come
 * to rest with a screen to compare. Nor does the model report the first page
 * by itself before the further ones, as the engine does.
 */
import { inView, type Grouping } from '../core/bundles';
import { isSearch, testOf, wordOf, type Test } from '../core/home';
import { applyOp, inverse, isNoop } from '../core/ops';
import type { Port, PortEvent } from '../core/port';
import { BY_ID, byId, INBOX, SEARCH, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import type { Sched } from './sched';
import type { Truth } from './truth';

/** How often (0 to 1) each habit shows. */
export interface Habits {
  /** A row Gmail was told to change stays in its list, looking as before, until the list is loaded again. */
  keptRow: number;
  /** Gmail shows no notice for an action. */
  noNotice: number;
  /** An action does nothing and says nothing (offline, a click Gmail dropped). */
  lost: number;
  /** The rows could not be found or ticked, or the email could not be opened. */
  refused: number;
  /** Gmail's Undo is gone when it is asked for. */
  undoGone: number;
  /** An email that is opened stays unread. */
  staysUnread: number;
  /** A read of the inbox comes out incomplete, and is made again (the engine's habit, see above). */
  cutRead: number;
  /** A change that would change nothing in Gmail for one of its conversations is refused: mail that is read has no "Mark as read" to press (the engine's habit too). */
  noButton: number;
}

export const NO_HABITS: Habits = { keptRow: 0, noNotice: 0, lost: 0, refused: 0, undoGone: 0, staysUnread: 0, cutRead: 0, noButton: 0 };
export const ALL_HABITS: Habits = { keptRow: 0.4, noNotice: 0.15, lost: 0.05, refused: 0.05, undoGone: 0.3, staysUnread: 0.1, cutRead: 0.6, noButton: 0.5 };

/** The first page of the inbox as Gmail drew it: the rows, the stamp of the request that loaded it, and the rows that stay as drawn. */
interface Drawn {
  stamp: number;
  rows: Facts[];
  /** The rows are all the list has. */
  whole: boolean;
  kept: Set<ThreadId>;
  /** How many conversations had been put at the top of Gmail's order when the rows were last drawn. */
  at: number;
}

/** Gmail marks an email it has up as read by itself: that is all "Mark as read" takes for a conversation found by its id, and nothing is pressed. */
const byItself = (op: Op): boolean => op.type === 'read' && op.on;
/** The changes Gmail's reader has a way for over the email that is being read. (Not that one, which has it already. And "Move to Inbox" is there only for one that was found by its id.) */
const inReader = (op: Op): boolean => op.type !== 'inbox' && !byItself(op);

// The engine's own numbers. It cannot be imported here (lib/structure.test.ts): sameNumbers.test.ts holds them to it.
/** How long the port waits for Gmail's notice before it reports 'silent'. */
export const PATIENCE = 4000;
/** And before it says that Gmail is slow over it. */
export const SLOW = 400;
/** How long the engine waits before it makes a read that came out incomplete again: twice as long each further time in a row. */
export const RETRY = 5000;
/** How many reads in a row come out incomplete at most. */
export const MAX_CUTS = 3;
/** So many pages of a search are gone through at the most for a change to many. */
export const PAGES = 6;

// Gmail's own.
/** How long its notice stands, and the Undo in it (9975 to 9987 ms on the real one). The page made for tests goes by this too (lib/fakepage/page.ts). */
export const NOTICE_FOR = 10_000;
/** How many rows a search shows at a time, where the inbox is all on one page. */
const FOUND = 50;

/** The words of a search a row does not answer, and Gmail does: who wrote the mail, and what it says. */
const byText = (term: string): Test | null => {
  const w = wordOf(term);
  const has = (f: Facts, text: string): boolean => [f.subject, ...f.senders].some((s) => s.toLowerCase().includes(text));
  if (!w) return (f) => has(f, term.toLowerCase());
  return /^from$/.test(w.op) ? (f) => f.senders.some((s) => s.toLowerCase().includes(w.value)) : null;
};

export class FakeGmail implements Port, Truth {
  /** The mailbox itself: the truth the tests compare the screen with. */
  readonly box = new Map<ThreadId, Facts>();
  /** Newest first. */
  readonly order: ThreadId[] = [];
  /** Every change Gmail made for us, in order. */
  readonly did: { cmd: number; op: Op; ids: ThreadId[] }[] = [];
  /** The email in the reader. */
  opened: ThreadId | null = null;
  /** Where what Gmail says goes. */
  emit: (ev: PortEvent) => void = () => {};
  /** Gmail changed the mailbox by itself (an opened email became read). */
  self: (id: ThreadId, op: Op) => void = () => {};
  /** Asked before Gmail changes a conversation by itself: false keeps it as it is. */
  quiet: (id: ThreadId) => boolean = () => true;
  knownUnread: (id: ThreadId) => boolean = () => true;
  /**
   * Conversations that are not as Gmail has let anyone know: one changed
   * outside and Gmail gave no sign of it, or Gmail left an email unread
   * that it opened. Only a fresh look at the conversation tells. True:
   * where it is (in the inbox or not) is as Gmail let know, the rest is not.
   */
  readonly behind = new Map<ThreadId, boolean>();

  private busy = false;
  /** Conversations Gmail has as read only because they were opened behind our list. */
  private quietly = new Set<ThreadId>();
  /** When the answer to the change Gmail was last told of is out: its notice, or the wait for one. Nothing more is told before (lib/engine/act/act.ts). */
  private heard = 0;
  /** The list: Gmail keeps it, and has it on show whenever nothing else is. */
  private home: Drawn | null = null;
  /** The action Gmail's Undo is for, and from when on the notice that carries that Undo is up. */
  private last: { cmd: number; op: Op; ids: ThreadId[]; from: number } | null = null;
  /** Conversations put at the top of Gmail's order (new mail, a new reply): the turn at which each was, last. */
  private topped = new Map<ThreadId, number>();
  private tops = 0;
  /** The last look by id came to nothing, or the last search: it was for this one. */
  private missed: ListKey | null = null;
  /** How many reads of the inbox in a row came out incomplete. */
  private cuts = 0;
  /** The wait before such a read is made again: which one counts. A read that is asked for calls it off. */
  private retry = 0;
  /** The wait is over: the core is told as soon as Gmail's list is on show and no request is with Gmail. */
  private redo = false;
  /** Changes that could not be made in the reader: the row in the list is next (the engine's habit). */
  private inRow = new Set<number>();
  /** The change that is told right now goes by way of a search, and whether that had all of its mail. */
  private found: { all: boolean } | null = null;
  /** A read is with Gmail, or a change by way of a search: this ends it before it is done. */
  private cutShort: (() => void) | null = null;

  /**
   * `pageSize`: how many rows of the inbox Gmail shows at a time (100 at
   * most on the real thing). 0: all of them, on one page.
   */
  constructor(
    private sched: Sched,
    private rand: () => number,
    readonly habits: Habits,
    private grouping: Grouping,
    private pageSize = 0,
  ) {}

  // ---- the port ----

  near(ids: readonly ThreadId[], op?: Op): boolean {
    // The reader takes the list's place: while it is up, only its own email is at hand, for what can be done there.
    return ids.every((id) => (this.opened === null ? this.drawn(id) : id === this.opened && (!op || inReader(op))));
  }

  kept(ids: readonly ThreadId[]): ThreadId[] {
    return ids.filter((id) => this.home?.rows.some((r) => r.id === id));
  }

  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number, among?: ListKey): void {
    if (among !== undefined) return this.gather(cmd, op, ids, among);
    this.begin();
    const near = () => this.near(ids, op) && !(this.opened !== null && this.inRow.has(cmd));
    const byRow = near() || this.kept(ids).length === ids.length;
    if (!byRow && ids.length > 1) throw new Error('several conversations were to be found by their ids at once');
    const way = near() ? 0 : byRow ? this.between(100, 400) : this.between(500, 1300);
    this.sched.after(Math.max(0, this.heard - this.sched.now) + this.between(60, 250) + way, () => {
      this.free();
      if (!near()) {
        // An email nobody is reading any more is left for it. (Also the very email it is about, where only its row has a way.)
        if (this.opened !== null) this.leave(false);
        if (this.kept(ids).length !== ids.length) {
          // (Mail that came in above has pushed a row off the page as the list came back: of several all have to be there, act/several.ts.)
          if (ids.length > 1) return this.emit({ type: 'refused', cmd });
          this.joins = op.type === 'inbox' ? { id: ids[0]!, cmd: null } : null;
          this.peek(ids[0]!, stamp, false, byItself(op));
          if (byItself(op)) return this.readThere(cmd, op, ids[0]!);
        }
      }
      const also = this.joins?.cmd ?? null;
      this.joins = null;
      const made = this.did.length;
      this.tell(cmd, op, ids, !byRow);
      if (also === null) return;
      // (Not tried where Gmail was not told of the first.)
      if (this.refusedNow === cmd) return this.emit({ type: 'refused', cmd: also, held: true });
      this.tell(also, { type: 'read', on: false }, ids, true);
      // One Undo at most, and nobody knows for which of the two (lib/engine/answers.ts).
      if (this.did.length > made) this.last = null;
    });
  }

  /** The conversation that is up to be brought back can be made unread in the same step: which it is, and the command for that where one was given. */
  private joins: { id: ThreadId; cmd: number | null } | null = null;
  /** The command that was refused last. */
  private refusedNow: number | null = null;
  also(cmd: number, op: Op, id: ThreadId): boolean {
    if (!this.joins || this.joins.cmd !== null || this.joins.id !== id || op.type !== 'read' || op.on) return false;
    this.joins.cmd = cmd;
    return true;
  }

  /**
   * Several are changed in the list of a search that has them together
   * (lib/engine/act/gather.ts): those of them that are on the first of its
   * pages that has any, some pages at the most.
   * Now and then nothing comes of it. Hurried, it is given up as long as
   * Gmail was not told.
   */
  private gather(cmd: number, op: Op, ids: readonly ThreadId[], among: ListKey): void {
    this.begin();
    if (this.near(ids, op) || this.kept(ids).length === ids.length) throw new Error('a search was to be made for what is at hand');
    let over = false;
    const end = (say: () => void) => (): void => {
      if (over) return;
      over = true;
      this.cutShort = null;
      this.free();
      say();
    };
    const whole = (): void => {
      if (this.opened !== null) this.leave(false);
      const found = Array.from({ length: PAGES }, (_, i) => i + 1).map((page) => this.finds(among, page).filter((f) => ids.includes(f.id)));
      const there = this.chance(this.habits.refused) ? [] : (found.find((some) => some.length) ?? []).map((f) => f.id);
      if (!there.length) return this.emit({ type: 'refused', cmd, among: true });
      this.found = { all: there.length === ids.length };
      this.tell(cmd, op, there, false);
      this.found = null;
    };
    this.sched.after(Math.max(0, this.heard - this.sched.now) + this.between(1300, 2400), end(whole));
    this.cutShort = () => {
      this.cutShort = null;
      this.sched.after(this.between(0, 120), end(() => this.emit({ type: 'refused', cmd, held: true })));
    };
  }

  /** Gmail opens the conversation behind our list: that shows where it is and which labels it has. And Gmail marks it as read: at once, or never. `stays`: it stays up until Gmail has. */
  private peek(id: ThreadId, stamp: number, asked: boolean, stays = false): void {
    const f = this.box.get(id);
    const known = !!f && this.knownUnread(id);
    if (f) {
      this.emit({ type: 'peeked', id });
      // (How it is apart from that it does not show.)
      if (this.behind.has(id)) this.behind.set(id, true);
    }
    this.emit({ type: 'rows', list: byId([id]), stamp, rows: this.query(byId([id])), complete: false, asked });
    if (!f?.unread) return;
    if (!stays && this.chance(this.habits.staysUnread)) return this.unshown(id);
    this.box.set(id, { ...f, unread: false });
    if (known) this.quietly.add(id);
    else this.self(id, { type: 'read', on: true });
  }

  /** "Mark as read" was asked for, and Gmail has the conversation up behind our list: it is read by that. Gmail has no notice for it, and so no Undo. */
  private readThere(cmd: number, op: Op, id: ThreadId): void {
    if (!this.box.has(id) || this.chance(this.habits.refused)) return this.emit({ type: 'refused', cmd });
    this.quietly.delete(id);
    this.did.push({ cmd, op, ids: [id] });
    this.last = null;
    this.emit({ type: 'told', cmd });
    this.emit({ type: 'acked', cmd, undo: false });
  }

  /** `byId`: the conversation was opened behind our list for it. */
  private tell(cmd: number, op: Op, ids: readonly ThreadId[], byId: boolean): void {
    // Deleted for good it is not found any more. A row whose conversation left the inbox somewhere else does not always take a press.
    const missing = ids.some((id) => !this.box.has(id) || (!byId && op.type !== 'inbox' && !this.box.get(id)!.inbox && this.chance(0.5)));
    this.refusedNow = null;
    if (missing || this.chance(this.habits.refused)) {
      this.refusedNow = cmd;
      // A star in the reader is a matter of a key and a click that may do nothing: its row in the list has a way of its own.
      if (missing || byId || op.type !== 'star' || this.opened === null) return this.emit({ type: 'refused', cmd, ...(this.found && { among: true }) });
      this.inRow.add(cmd);
      return this.emit({ type: 'refused', cmd, row: true });
    }
    // (Opened by its id a conversation has Archive, Delete, Mark as unread and Move to Inbox wherever it is: only the label menu and the star say there that nothing is to be done. Live 2026-12-23.)
    const always = byId && op.type !== 'label' && op.type !== 'star';
    if (ids.some((id) => isNoop(op, this.box.get(id)!)) && this.chance(this.habits.noButton) && !always) return void (this.refusedNow = cmd), this.emit({ type: 'refused', cmd, ...(this.found && { among: true }) });
    if (this.chance(this.habits.lost)) {
      this.emit({ type: 'told', cmd, ...(this.found?.all === false && { ids: [...ids] }) });
      this.heard = this.sched.now + PATIENCE;
      return this.answer(PATIENCE, { type: 'silent', cmd });
    }
    this.change(cmd, op, ids, byId);
  }

  /** What comes of a change Gmail was just told of is heard in `ms`. Where that takes long, whoever waits for it hears that first. */
  private answer(ms: number, ev: Extract<PortEvent, { type: 'acked' | 'silent' }>): void {
    if (ms > SLOW) this.sched.after(SLOW, () => this.emit({ type: 'slow', cmd: ev.cmd }));
    this.sched.after(ms, () => this.emit(ev));
  }

  undo(cmd: number, of: number): void {
    this.begin();
    // Gmail's notice for that action, the one that carries its Undo, may still be on its way: it is waited for.
    const coming = this.last?.cmd === of ? Math.max(0, this.last.from - this.sched.now) : 0;
    this.sched.after(coming + this.between(60, 250), () => {
      this.free();
      const l = this.last;
      const gone = !l || l.cmd !== of || this.sched.now - l.from > NOTICE_FOR || l.ids.some((id) => !this.box.has(id));
      if (gone || this.chance(this.habits.undoGone)) return this.emit({ type: 'refused', cmd });
      this.change(cmd, inverse(l!.op), l!.ids);
      this.last = null; // Gmail offers no Undo for an Undo
    });
  }

  read(list: ListKey, stamp: number, page?: number): void {
    this.begin();
    if (isSearch(list)) return this.search(list, stamp, page);
    if (list !== INBOX) return this.lookAt(list, stamp);
    this.retry++;
    // The inbox is gone through page by page.
    const further = this.pages() - 1;
    // (Its first page by itself, where there are more.)
    const only = page === 1 && further > 0;
    const from = this.sched.now;
    const first = this.between(300, 1300);
    const each = further > 0 ? this.between(100, 900) : 0;
    const whole = (): void => {
      // Whatever was to be read again, this read does.
      this.redo = false;
      if (this.cuts < MAX_CUTS && this.chance(this.habits.cutRead)) return this.cut(stamp);
      this.cuts = 0;
      this.load(stamp, only ? 1 : undefined);
    };
    this.reading(only ? first : first + further * each, whole, () => {
      const since = this.sched.now - from - first;
      if (since >= 0) return this.load(stamp, 1 + (each ? Math.floor(since / each) : 0));
      // Its first page is not in yet. Gmail may be back on its list by now, or not.
      if (this.opened !== null && this.rand() < 0.5) this.leave(false);
      this.emit({ type: 'rows', list: INBOX, stamp, rows: [], complete: false, asked: true });
    });
  }

  /** A read is with Gmail, and done in `ms`. Hurried, it is over in a moment, and `part` says what there is by then. */
  private reading(ms: number, whole: () => void, part: () => void): void {
    let over = false;
    const end = (say: () => void) => (): void => {
      if (over) return;
      over = true;
      this.cutShort = null;
      this.free();
      say();
    };
    this.sched.after(ms, end(whole));
    this.cutShort = () => {
      this.cutShort = null;
      this.sched.after(this.between(0, 120), end(part));
    };
  }

  /** The user waits for something else: the read that is with Gmail, where there is one, ends with what it has. (It is not made again by itself: whoever asked for it knows that it was cut.) */
  hurry(): void {
    this.cutShort?.();
  }

  /** What a search shows: its first page. */
  finds(list: ListKey, page = 1): Facts[] {
    const size = this.pageSize || FOUND;
    return this.query(list).slice((page - 1) * size, page * size);
  }

  /** A search is made, and its first page read, or the one that was asked for. Now and then it does not come through (never twice in a row, as with a look by id), and hurried it comes to nothing. */
  private search(list: ListKey, stamp: number, n?: number): void {
    const none = (): void => this.emit({ type: 'rows', list, stamp, rows: [], complete: false, asked: true });
    const whole = (): void => {
      if (this.opened !== null) this.leave(false);
      const lost = this.missed !== list && this.chance(this.habits.refused);
      this.missed = lost ? list : null;
      if (lost) return none();
      const all = this.query(list);
      const size = this.pageSize || FOUND;
      const from = ((n ?? 1) - 1) * size;
      const rows = all.slice(from, from + size);
      this.known(rows, false);
      const page = n === undefined ? {} : { page: { n, to: rows.length && from + rows.length, total: all.length, says: String(all.length) } };
      this.emit({ type: 'rows', list, stamp, rows, complete: !rows.length || rows.length === all.length, asked: true, ...page });
    };
    this.reading(this.between(1200, 2300), whole, none);
  }

  /** A conversation is looked at by its id: where it is and which labels it has. Now and then it does not come up (never twice in a row, so that every run comes to an end that can be told). */
  private lookAt(list: ListKey, stamp: number): void {
    const ids = list.slice(BY_ID.length).split(',');
    if (ids.length > 1) throw new Error('several conversations were to be looked at at once');
    const nothing = (): void => this.emit({ type: 'rows', list, stamp, rows: [], complete: false, asked: true });
    // (The one that is up is looked at right there, and Gmail goes nowhere for it.)
    if (this.opened === ids[0]) return this.reading(this.between(0, 60), () => this.emit({ type: 'rows', list, stamp, rows: this.query(list), complete: false, asked: true }), nothing);
    const whole = (): void => {
      if (this.opened !== null) this.leave(false);
      if (this.missed !== list && this.chance(this.habits.refused)) {
        this.missed = list;
        return nothing();
      }
      this.missed = null;
      this.peek(ids[0]!, stamp, true);
    };
    this.reading(this.between(500, 1300), whole, nothing);
  }

  open(id: ThreadId): void {
    this.begin();
    this.sched.after(this.between(150, 900), () => {
      this.free();
      if (!this.box.has(id) || this.chance(this.habits.refused)) {
        // Gmail could not show it: it stays on the email it had, or is left with none.
        if (this.opened !== null && this.rand() < 0.5) this.opened = null;
        this.emit({ type: 'opened', id: this.opened, asked: true });
        if (this.opened === null) this.redraw();
        return;
      }
      this.opened = id;
      this.emit({ type: 'opened', id, asked: true });
      // Opened behind our list before, it is read already: from here on by the user.
      if (this.quietly.delete(id) && !this.box.get(id)!.unread) this.self(id, { type: 'read', on: true });
      // Gmail marks an email read by itself: at once, after a few seconds, or never.
      if (!this.chance(this.habits.staysUnread)) this.sched.after(this.between(0, 3200), () => this.markRead(id));
      else if (this.box.get(id)!.unread) this.unshown(id);
    });
  }

  close(): void {
    this.begin();
    this.sched.after(this.between(50, 300), () => {
      this.free();
      this.leave(true);
    });
  }

  // ---- the world outside ----

  /** The user leaves the reader with Gmail's own Back button. */
  back(): void {
    if (this.opened === null) return;
    this.opened = null;
    this.emit({ type: 'left' });
    this.redraw();
    this.readAgain();
  }

  /** New mail. Gmail may put it in the list on show by itself. */
  arrive(f: Facts): void {
    this.box.set(f.id, f);
    this.order.unshift(f.id);
    this.topped.set(f.id, ++this.tops);
    this.later(0.7, f.id);
  }

  /** A change made somewhere else: another device, a filter. */
  elsewhere(id: ThreadId, op: Op): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, applyOp(op, f));
    if (op.type === 'read') this.quietly.delete(id);
    this.renew(id);
    this.later(0.5, id);
  }

  /** A new reply: the conversation goes to the top, unread, and back in the inbox. */
  bump(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, { ...f, unread: true, inbox: true, trash: false });
    this.quietly.delete(id);
    this.order.splice(this.order.indexOf(id), 1);
    this.order.unshift(id);
    this.topped.set(id, ++this.tops);
    this.renew(id);
    this.later(0.7, id);
  }

  /** Deleted for good somewhere else: the mailbox no longer has it at all. */
  vanish(id: ThreadId): void {
    if (!this.box.delete(id)) return;
    this.order.splice(this.order.indexOf(id), 1);
    if (this.opened === id) this.leave(false);
    this.later(0.5, id);
  }

  /** The mail a list of Gmail's holds right now, in Gmail's order. */
  query(list: ListKey): Facts[] {
    if (list.startsWith(BY_ID)) {
      const ids = list.slice(BY_ID.length).split(',');
      // Looked up by itself, a conversation says where it is: in the inbox, in Trash, or neither.
      return this.order.filter((id) => ids.includes(id)).map((id) => ({ ...this.box.get(id)!, trash: !!this.box.get(id)!.trash }));
    }
    const all = this.order.map((id) => this.box.get(id)!);
    if (!isSearch(list)) return all.filter((f) => inView(list, f, this.grouping));
    // Mail in Trash is in no search that does not ask for it.
    const test = testOf(list.slice(SEARCH.length), byText);
    if (!test) throw new Error(`the model of Gmail cannot search for ${list}`);
    const anywhere = /\bin:anywhere\b/.test(list);
    return all.filter((f) => (anywhere || !f.trash) && test(f) === true);
  }

  /**
   * Gmail draws the page on show again by itself: new mail comes in, mail
   * that left goes out. Rows it keeps stay as they were drawn. The page as
   * a whole is as old as the request that loaded it ('page'). A row that
   * is new on it, was put at its top, or says something else than it did,
   * was drawn just now ('news').
   */
  redraw(): void {
    const s = this.home;
    // The list is not on the page while an email is read.
    if (!s || this.opened !== null) return;
    const drawn = new Map(s.rows.map((r) => [r.id, r]));
    const now = new Map(this.query(INBOX).map((f) => [f.id, f]));
    const stays = (id: ThreadId) => s.kept.has(id) && drawn.has(id);
    const all = this.order.filter((id) => now.has(id) || stays(id)).map((id) => (stays(id) ? drawn.get(id)! : now.get(id)!));
    s.rows = this.firstOf(all);
    s.whole = s.rows.length === all.length;
    this.emit({ type: 'page', list: INBOX, stamp: s.stamp, rows: s.rows, complete: s.whole });
    const since = s.at;
    s.at = this.tops;
    const moved = (id: ThreadId) => (this.topped.get(id) ?? 0) > since;
    // A row Gmail keeps is not drawn anew, wherever it is put.
    const news = s.rows.filter((r) => drawn.get(r.id) !== r && (moved(r.id) || JSON.stringify(drawn.get(r.id)) !== JSON.stringify(r)));
    if (news.length) {
      this.known(news, false);
      this.emit({ type: 'news', list: INBOX, rows: news });
    }
    if (s !== this.home) return;
    // A row taken off the first page of the inbox left the inbox, unless mail that came in above it pushed it
    // over the page's end. It was not pushed when a row below it is still in its place on the page (one put at
    // the top meanwhile is not), and with the whole inbox on the page none was.
    const here = new Set(s.rows.map((r) => r.id));
    const was = [...drawn.keys()];
    const inPlace = (id: ThreadId) => here.has(id) && !moved(id);
    const last = was.reduce((at, id, i) => (inPlace(id) ? i : at), -1);
    const gone = was.filter((id, i) => !here.has(id) && (s.whole || i < last));
    if (!gone.length) return;
    for (const id of gone) if (this.behind.has(id)) this.behind.set(id, true);
    this.emit({ type: 'gone', ids: gone });
  }

  /**
   * Gmail shows what changed outside: it draws the page on show again, and
   * when that is not the whole inbox, all there is to say is that the inbox
   * changed.
   */
  catchUp(): void {
    this.redraw();
    const s = this.home;
    if (!s || !s.whole || this.opened !== null) this.emit({ type: 'stale' });
  }

  // ---- inside ----

  private begin(): void {
    if (this.busy) throw new Error('two requests were with Gmail at once');
    this.busy = true;
  }

  /** The request is answered. */
  private free(): void {
    this.busy = false;
    this.readAgain();
  }

  /** The inbox is to be read again, where that is due and Gmail is on its list with nothing to do: said right after what is going on now. */
  private readAgain(): void {
    if (!this.redo) return;
    this.sched.after(0, () => {
      if (!this.redo || this.busy || this.opened !== null) return;
      this.redo = false;
      this.emit({ type: 'stale' });
    });
  }

  /** A read of the inbox comes out incomplete: with no rows, or with those of its first pages. It is made again later. */
  private cut(stamp: number): void {
    const wait = RETRY << this.cuts++;
    // Gmail was only taken somewhere else, and is back in a moment; or there is nothing to do but try again in a while.
    const mine = ++this.retry;
    this.sched.after(this.chance(0.3) ? this.between(100, 2000) : wait, () => {
      if (mine !== this.retry) return;
      this.redo = true;
      this.readAgain();
    });
    if (this.chance(0.4)) {
      if (this.opened !== null) this.leave(false);
      this.emit({ type: 'rows', list: INBOX, stamp, rows: [], complete: false, asked: true });
      return;
    }
    this.load(stamp, 1 + Math.floor(this.rand() * this.pages()));
  }

  /** News of a conversation from outside: Gmail draws its row anew when it next draws, also one it had kept as it was. */
  private renew(id: ThreadId): void {
    this.home?.kept.delete(id);
  }

  private drawn(id: ThreadId): boolean {
    return !!this.home?.rows.some((r) => r.id === id);
  }

  /** How many pages the inbox has. */
  private pages(): number {
    return this.pageSize > 0 ? Math.max(1, Math.ceil(this.query(INBOX).length / this.pageSize)) : 1;
  }

  /** The rows of the first page. */
  private firstOf(all: Facts[]): Facts[] {
    return this.pageSize > 0 ? all.slice(0, this.pageSize) : all;
  }

  /**
   * Gmail loads the inbox: its rows are fresh, and the reader is left. All
   * of it is reported, and its first page is left on show. `cut`: the read
   * got no further than that many pages, or cannot tell that they are all.
   */
  private load(stamp: number, cut?: number): void {
    if (this.opened !== null) {
      this.opened = null;
      this.emit({ type: 'opened', id: null, asked: false });
    }
    const all = this.query(INBOX);
    const rows = this.firstOf(all);
    this.home = { stamp, rows, whole: rows.length === all.length, kept: new Set(), at: this.tops };
    const said = cut !== undefined && this.pageSize > 0 ? all.slice(0, cut * this.pageSize) : all;
    const complete = cut === undefined;
    this.known(said, complete);
    this.emit({ type: 'rows', list: INBOX, stamp, rows: said, complete, asked: true });
  }

  /** Rows as they are right now are let know: whatever was not known of these conversations is from here on. */
  private known(rows: Facts[], complete: boolean): void {
    for (const r of rows) this.behind.delete(r.id);
    if (!complete) return;
    // The whole inbox also says where every other conversation is: not in it. Of mail that no longer exists that is all there is to say.
    for (const id of [...this.behind.keys()]) {
      if (this.box.has(id)) this.behind.set(id, true);
      else this.behind.delete(id);
    }
  }

  /** Gmail did not do what it lets everyone expect of it: how the conversation is, apart from where, is not as anyone knows. */
  private unshown(id: ThreadId): void {
    if (!this.behind.has(id)) this.behind.set(id, true);
  }

  /** Gmail makes the change, says so (or not), and takes the rows out of its list (or not). */
  private change(cmd: number, op: Op, ids: readonly ThreadId[], byId = false): void {
    const changed = ids.filter((id) => !isNoop(op, this.box.get(id)!));
    for (const id of changed) this.box.set(id, applyOp(op, this.box.get(id)!));
    if (op.type === 'read') for (const id of ids) this.quietly.delete(id);
    this.did.push({ cmd, op, ids: changed });
    // A star gets no notice from Gmail: the star on the row is all that shows, and there is no Undo for it.
    const undo = op.type !== 'star';
    // Now and then no notice comes at all: then there is no Undo to press either.
    const quiet = this.chance(this.habits.noNotice);
    const notice = undo ? this.between(60, 1800) : this.between(20, 200);
    // Gmail leaves an email it has just archived, deleted or marked unread, one that is being read as well as one it
    // opened by its id: that shows that it took the press. (Of a star that shows by itself there. Of a label, and of
    // mail that is moved to the inbox, only a notice tells.)
    const goes = op.type === 'archive' || op.type === 'trash' || (op.type === 'read' && !op.on);
    const leaves = goes && this.opened !== null && ids.includes(this.opened);
    const silent = quiet && !leaves && !(byId && (goes || op.type === 'star'));
    // (Told two things in one step, `also`, it is heard of both before anything else is asked of it: else the notice for
    // one part of a change came as the next part was told, and was taken for that one's.)
    this.heard = Math.max(this.heard, this.sched.now + (silent ? PATIENCE : notice));
    // Undo sends the opposite change for the conversations the action named, whether or not it changed them.
    this.last = undo && !quiet ? { cmd, op, ids: [...ids], from: this.sched.now + notice } : null;
    for (const id of changed) if (this.chance(this.habits.keptRow)) this.home?.kept.add(id);
    // 'told' comes before anything that shows what the change did.
    this.emit({ type: 'told', cmd, ...(this.found?.all === false && { ids: [...ids] }) });
    if (leaves) this.leave(false);
    if (silent) this.answer(PATIENCE, { type: 'silent', cmd });
    else this.answer(notice, { type: 'acked', cmd, undo: undo && !quiet });
    this.sched.after(this.between(50, 1100), () => this.redraw());
  }

  /** The reader closes, and the list is on the page again. */
  private leave(asked: boolean): void {
    this.opened = null;
    this.emit({ type: 'opened', id: null, asked });
    this.redraw();
    this.readAgain();
  }

  private markRead(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f?.unread) return;
    // The reader was left before Gmail got to it: the email stays unread.
    if (this.opened !== id || !this.quiet(id)) {
      this.unshown(id);
      return;
    }
    this.box.set(id, { ...f, unread: false });
    this.self(id, { type: 'read', on: true });
    this.redraw();
  }

  /**
   * Gmail shows a change from outside by itself, a little later, or not
   * until the list is loaded again. Until a row of the conversation shows
   * it, nobody knows of it: drawing the page again may show nothing new.
   */
  private later(p: number, id: ThreadId): void {
    this.behind.set(id, false);
    if (this.chance(p)) this.sched.after(this.between(100, 2000), () => this.catchUp());
  }

  private chance(p: number): boolean {
    return p > 0 && this.rand() < p;
  }

  private between(lo: number, hi: number): number {
    return lo + Math.floor(this.rand() * (hi - lo));
  }
}
