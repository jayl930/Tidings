/**
 * A model of Gmail, as much of it as the core can see: a mailbox, the one
 * list Gmail has on show, its reader, and Gmail's habits. The list is the
 * first page of the inbox: Gmail keeps that one, and comes back to it after
 * another page or conversations looked up by id were on show in its place
 * (live 2026-12-23: only the first page's list is kept). Each habit found on the
 * real thing is a rule here, so every random run meets all of them, mixed
 * and with random timing. A new habit seen live is added here, once.
 *
 * It speaks the same Port as the engine. Times are those measured on real
 * Gmail (2026-12): a list loads in 0.5-1.3s, a further page of the inbox in
 * 1-1.7s, an email opens by its id in 0.15-0.7s. After an action the row
 * leaves the inbox's list in 0.05-0.3s and Gmail's notice with Undo comes
 * in 0.1-0.4s (live 2026-12-23); both have been seen to take a second or
 * more in other lists, and a row has been seen to stay.
 */
import { inView, type Grouping } from '../core/bundles';
import { applyOp, inverse, isNoop } from '../core/ops';
import type { Port, PortEvent } from '../core/port';
import { BY_ID, byId, INBOX, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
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
}

export const NO_HABITS: Habits = { keptRow: 0, noNotice: 0, lost: 0, refused: 0, undoGone: 0, staysUnread: 0 };
export const ALL_HABITS: Habits = { keptRow: 0.4, noNotice: 0.15, lost: 0.05, refused: 0.05, undoGone: 0.3, staysUnread: 0.1 };

/** A list as Gmail drew it: which page, the rows, the stamp of the request that loaded it, and the rows that stay as drawn. */
interface Drawn {
  list: ListKey;
  stamp: number;
  page: number;
  rows: Facts[];
  /** The rows are all the list has. */
  whole: boolean;
  kept: Set<ThreadId>;
  /** How many conversations had been put at the top of Gmail's order when the rows were last drawn. */
  at: number;
}

/** How long the port waits for Gmail's notice before it reports 'silent'. */
const PATIENCE = 2500;
/** How long Gmail offers Undo for its last action. */
const UNDO_FOR = 5000;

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
  /**
   * Conversations that are not as Gmail has let anyone know: one changed
   * outside and Gmail gave no sign of it, or Gmail left an email unread
   * that it opened. Only a fresh look at the conversation tells. True:
   * where it is (in the inbox or not) is as Gmail let know, the rest is not.
   */
  readonly behind = new Map<ThreadId, boolean>();

  private busy = false;
  /** The first page of the inbox: Gmail keeps it, and has it on show whenever nothing else is. */
  private home: Drawn | null = null;
  /** Another page of the inbox, or conversations looked up by id: on show in its place for as long as that takes. */
  private aside: Drawn | null = null;
  /** The action Gmail's Undo is for, and from when on the notice that carries that Undo is up. */
  private last: { cmd: number; op: Op; ids: ThreadId[]; at: number; from: number } | null = null;
  /** Conversations put at the top of Gmail's order (new mail, a new reply): the turn at which each was, last. */
  private topped = new Map<ThreadId, number>();
  private tops = 0;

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

  near(ids: readonly ThreadId[]): boolean {
    // The reader takes the list's place: while it is up, only its own email is at hand.
    return ids.every((id) => (this.opened === null ? this.drawn(id) : id === this.opened));
  }

  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number): void {
    this.begin();
    this.sched.after(this.between(60, 250) + (this.near(ids) ? 0 : this.between(500, 1300)), () => {
      this.busy = false;
      if (!this.near(ids)) this.find(ids, stamp);
      this.tell(cmd, op, ids);
      this.goHome();
    });
  }

  private tell(cmd: number, op: Op, ids: readonly ThreadId[]): void {
    // A conversation that left the inbox is not always found again.
    const missing = ids.some((id) => !this.box.has(id) || (op.type !== 'inbox' && !this.box.get(id)!.inbox && this.chance(0.5)));
    if (missing || this.chance(this.habits.refused)) return this.emit({ type: 'refused', cmd });
    if (this.chance(this.habits.lost)) {
      this.emit({ type: 'told', cmd });
      this.sched.after(PATIENCE, () => this.emit({ type: 'silent', cmd }));
      return;
    }
    this.change(cmd, op, ids);
  }

  undo(cmd: number, of: number): void {
    this.begin();
    // Gmail's notice for that action, the one that carries its Undo, may still be on its way: it is waited for.
    const coming = this.last?.cmd === of ? Math.max(0, this.last.from - this.sched.now) : 0;
    this.sched.after(coming + this.between(60, 250), () => {
      this.busy = false;
      const l = this.last;
      const gone = !l || l.cmd !== of || this.sched.now - l.at > UNDO_FOR || l.ids.some((id) => !this.box.has(id));
      if (gone || this.chance(this.habits.undoGone)) return this.emit({ type: 'refused', cmd });
      this.change(cmd, inverse(l!.op), l!.ids);
      this.last = null; // Gmail offers no Undo for an Undo
    });
  }

  read(list: ListKey, stamp: number): void {
    this.begin();
    // The inbox is gone through page by page.
    const further = this.paged(list) ? Math.ceil(this.query(list).length / this.pageSize) - 1 : 0;
    this.sched.after(this.between(300, 1300) + (further > 0 ? further * this.between(100, 900) : 0), () => {
      this.busy = false;
      this.load(list, stamp, 0, true);
      this.goHome();
    });
  }

  open(id: ThreadId): void {
    this.begin();
    this.sched.after(this.between(150, 900), () => {
      this.busy = false;
      if (!this.box.has(id) || this.chance(this.habits.refused)) {
        // Gmail could not show it: it stays on the email it had, or is left with none.
        if (this.opened !== null && this.rand() < 0.5) this.opened = null;
        this.emit({ type: 'opened', id: this.opened, asked: true });
        if (this.opened === null) this.redraw();
        return;
      }
      this.opened = id;
      this.emit({ type: 'opened', id, asked: true });
      // Gmail marks an email read by itself: at once, after a few seconds, or never.
      if (!this.chance(this.habits.staysUnread)) this.sched.after(this.between(0, 3200), () => this.markRead(id));
      else if (this.box.get(id)!.unread) this.unshown(id);
    });
  }

  close(): void {
    this.begin();
    this.sched.after(this.between(50, 300), () => {
      this.busy = false;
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
    this.renew(id);
    this.later(0.5, id);
  }

  /** A new reply: the conversation goes to the top, unread, and back in the inbox. */
  bump(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, { ...f, unread: true, inbox: true, trash: false });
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
    return this.order.map((id) => this.box.get(id)!).filter((f) => inView(list, f, this.grouping));
  }

  /**
   * Gmail draws the page on show again by itself: new mail comes in, mail
   * that left goes out. Rows it keeps stay as they were drawn. The page as
   * a whole is as old as the request that loaded it ('page'). A row that
   * is new on it, was put at its top, or says something else than it did,
   * was drawn just now ('news').
   */
  redraw(): void {
    const s = this.shown;
    // The list is not on the page while an email is read.
    if (!s || this.opened !== null) return;
    const drawn = new Map(s.rows.map((r) => [r.id, r]));
    const now = new Map(this.query(s.list).map((f) => [f.id, f]));
    const stays = (id: ThreadId) => s.kept.has(id) && drawn.has(id);
    const all = this.order.filter((id) => now.has(id) || stays(id)).map((id) => (stays(id) ? drawn.get(id)! : now.get(id)!));
    s.rows = this.pageOf(s.list, all, s.page);
    s.whole = s.rows.length === all.length;
    this.emit({ type: 'page', list: s.list, stamp: s.stamp, rows: s.rows, complete: s.list === INBOX && s.whole });
    const since = s.at;
    s.at = this.tops;
    const moved = (id: ThreadId) => (this.topped.get(id) ?? 0) > since;
    // A row Gmail keeps is not drawn anew, wherever it is put.
    const news = s.rows.filter((r) => drawn.get(r.id) !== r && (moved(r.id) || JSON.stringify(drawn.get(r.id)) !== JSON.stringify(r)));
    if (news.length) {
      this.known(news, false);
      this.emit({ type: 'news', list: s.list, rows: news });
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
    const s = this.shown;
    if (!s || s.list !== INBOX || !s.whole || this.opened !== null) this.emit({ type: 'stale' });
  }

  // ---- inside ----

  private begin(): void {
    if (this.busy) throw new Error('two requests were with Gmail at once');
    this.busy = true;
  }

  /** The list on show. */
  private get shown(): Drawn | null {
    return this.aside ?? this.home;
  }

  /** Done with what was on show in its place: the first page of the inbox is back, as Gmail kept it. */
  private goHome(): void {
    if (!this.aside) return;
    this.aside = null;
    this.redraw();
  }

  /** News of a conversation from outside: Gmail draws its row anew when it next draws, also one it had kept as it was. */
  private renew(id: ThreadId): void {
    this.home?.kept.delete(id);
    this.aside?.kept.delete(id);
  }

  private drawn(id: ThreadId): boolean {
    return !!this.shown?.rows.some((r) => r.id === id);
  }

  private paged(list: ListKey): boolean {
    return this.pageSize > 0 && list === INBOX;
  }

  /** The rows of one page (from 0) of a list. Only the inbox comes in pages. */
  private pageOf(list: ListKey, all: Facts[], page: number): Facts[] {
    return this.paged(list) ? all.slice(page * this.pageSize, (page + 1) * this.pageSize) : all;
  }

  /**
   * Gmail loads a list: its rows are fresh, and the reader is left. A read
   * that was asked for reports the whole list, and leaves its first page on
   * show; otherwise the one page that is on show is all that is reported.
   */
  private load(list: ListKey, stamp: number, page: number, asked: boolean): void {
    if (this.opened !== null) {
      this.opened = null;
      this.emit({ type: 'opened', id: null, asked: false });
    }
    const all = this.query(list);
    const rows = this.pageOf(list, all, page);
    const whole = rows.length === all.length;
    const drawn: Drawn = { list, stamp, page, rows, whole, kept: new Set(), at: this.tops };
    const first = list === INBOX && page === 0;
    this.aside = first ? null : drawn;
    if (first) this.home = drawn;
    const [said, complete] = asked ? [all, list === INBOX] : [rows, list === INBOX && whole];
    this.known(said, complete);
    this.emit({ type: 'rows', list, stamp, rows: said, complete, asked });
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

  /** The conversations are not at hand: Gmail goes to the page of the inbox the first of them is on when they are all in the inbox, else looks them up by id. */
  private find(ids: readonly ThreadId[], stamp: number): void {
    const inbox = this.query(INBOX).map((f) => f.id);
    if (!ids.every((id) => inbox.includes(id))) return this.load(byId(ids), stamp, 0, false);
    this.load(INBOX, stamp, this.paged(INBOX) ? Math.floor(inbox.indexOf(ids[0]!) / this.pageSize) : 0, false);
  }

  /** Gmail makes the change, says so (or not), and takes the rows out of its list (or not). */
  private change(cmd: number, op: Op, ids: readonly ThreadId[]): void {
    const changed = ids.filter((id) => !isNoop(op, this.box.get(id)!));
    for (const id of changed) this.box.set(id, applyOp(op, this.box.get(id)!));
    this.did.push({ cmd, op, ids: changed });
    // A star gets no notice from Gmail: the star on the row is all that shows, and there is no Undo for it.
    const undo = op.type !== 'star';
    // Now and then no notice comes at all: then there is no Undo to press either.
    const quiet = this.chance(this.habits.noNotice);
    const notice = undo ? this.between(60, 1800) : this.between(20, 200);
    // Undo sends the opposite change for the conversations the action named, whether or not it changed them.
    this.last = undo && !quiet ? { cmd, op, ids: [...ids], at: this.sched.now, from: this.sched.now + notice } : null;
    for (const id of changed) if (this.chance(this.habits.keptRow)) this.shown?.kept.add(id);
    // 'told' comes before anything that shows what the change did.
    this.emit({ type: 'told', cmd });
    // Gmail leaves an email it has just archived, deleted or marked unread.
    const leaves = op.type === 'archive' || op.type === 'trash' || (op.type === 'read' && !op.on);
    if (leaves && this.opened !== null && ids.includes(this.opened)) this.leave(false);
    if (quiet) this.sched.after(PATIENCE, () => this.emit({ type: 'silent', cmd }));
    else this.sched.after(notice, () => this.emit({ type: 'acked', cmd, undo }));
    this.sched.after(this.between(50, 1100), () => this.redraw());
  }

  /** The reader closes, and the list is on the page again. */
  private leave(asked: boolean): void {
    this.opened = null;
    this.emit({ type: 'opened', id: null, asked });
    this.redraw();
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
