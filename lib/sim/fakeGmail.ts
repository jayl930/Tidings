/**
 * A model of Gmail, as much of it as the core can see: a mailbox, the one
 * list Gmail has on show, its reader, and Gmail's habits. Each habit found
 * on the real thing is a rule here, so every random run meets all of them,
 * mixed and with random timing. A new habit seen live is added here, once.
 *
 * It speaks the same Port as the engine. Times are those measured on real
 * Gmail (2026-12): a search loads in 0.5-1.3s, Gmail's notice with Undo
 * comes 0.25-1.8s after an action, an archived row leaves the list after
 * 0.8-1.1s, or stays.
 */
import { inView, isBundleList, type Grouping } from '../core/bundles';
import { applyOp, inverse, isNoop } from '../core/ops';
import type { Port, PortEvent } from '../core/port';
import { BY_ID, byId, INBOX, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import type { Sched } from './sched';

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

/** How long the port waits for Gmail's notice before it reports 'silent'. */
const PATIENCE = 2500;
/** How long Gmail offers Undo for its last action. */
const UNDO_FOR = 5000;

export class FakeGmail implements Port {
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

  private busy = false;
  /** The list on show, its rows as they were drawn, and the stamp of the request that loaded it. */
  private shown: { list: ListKey; stamp: number; rows: Facts[] } | null = null;
  /** Rows on show that stay as drawn. */
  private kept = new Set<ThreadId>();
  /** The action Gmail's Undo is for. */
  private last: { cmd: number; op: Op; ids: ThreadId[]; at: number } | null = null;

  /**
   * `split`: the reader beside the list (right split), so rows stay at hand
   * while an email is open. Without it the reader takes the list's place.
   */
  constructor(
    private sched: Sched,
    private rand: () => number,
    readonly habits: Habits,
    private grouping: Grouping,
    private split = false,
  ) {}

  // ---- the port ----

  near(ids: readonly ThreadId[]): boolean {
    const listed = this.opened === null || this.split;
    return ids.every((id) => id === this.opened || (listed && this.drawn(id)));
  }

  act(cmd: number, op: Op, ids: readonly ThreadId[], stamp: number): void {
    this.begin();
    this.sched.after(this.between(60, 250) + (this.near(ids) ? 0 : this.between(500, 1300)), () => {
      this.busy = false;
      if (!this.near(ids)) this.find(ids, stamp);
      // A conversation that left the inbox is not always found again.
      const missing = ids.some((id) => !this.box.has(id) || (op.type !== 'inbox' && !this.box.get(id)!.inbox && this.chance(0.5)));
      if (missing || this.chance(this.habits.refused)) return this.emit({ type: 'refused', cmd });
      if (this.chance(this.habits.lost)) {
        this.emit({ type: 'told', cmd });
        this.sched.after(PATIENCE, () => this.emit({ type: 'silent', cmd }));
        return;
      }
      this.change(cmd, op, ids);
    });
  }

  undo(cmd: number, of: number): void {
    this.begin();
    this.sched.after(this.between(60, 250), () => {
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
    this.sched.after(this.between(300, 1300), () => {
      this.busy = false;
      this.load(list, stamp, true);
    });
  }

  open(id: ThreadId, list: ListKey, stamp: number): void {
    this.begin();
    this.sched.after(this.between(150, 900) + (this.drawn(id) ? 0 : this.between(500, 1300)), () => {
      this.busy = false;
      if (!this.box.has(id) || this.chance(this.habits.refused)) return this.emit({ type: 'opened', id: this.opened, asked: true });
      if (!this.drawn(id)) this.load(list, stamp, false);
      this.opened = id;
      this.emit({ type: 'opened', id, asked: true });
      // Gmail marks an email read by itself: at once, after a few seconds, or never.
      if (!this.chance(this.habits.staysUnread)) this.sched.after(this.between(0, 3200), () => this.markRead(id));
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

  /** New mail. Gmail may put it in the list on show by itself. */
  arrive(f: Facts): void {
    this.box.set(f.id, f);
    this.order.unshift(f.id);
    this.later(0.7);
  }

  /** A change made somewhere else: another device, a filter. */
  elsewhere(id: ThreadId, op: Op): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, applyOp(op, f));
    this.later(0.5);
  }

  /** A new reply: the conversation goes to the top, unread, and back in the inbox. */
  bump(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, { ...f, unread: true, inbox: true, trash: false });
    this.order.splice(this.order.indexOf(id), 1);
    this.order.unshift(id);
    this.later(0.7);
  }

  /** Deleted for good somewhere else: the mailbox no longer has it at all. */
  vanish(id: ThreadId): void {
    if (!this.box.delete(id)) return;
    this.order.splice(this.order.indexOf(id), 1);
    if (this.opened === id) this.leave(false);
    this.later(0.5);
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
   * Gmail draws the list on show again by itself: new mail comes in, mail
   * that left goes out. Rows it keeps stay as they were drawn.
   */
  redraw(): void {
    const s = this.shown;
    // Without the split the list is not on the page while an email is read.
    if (!s || (this.opened !== null && !this.split)) return;
    const drawn = new Map(s.rows.map((r) => [r.id, r]));
    const now = new Set(this.query(s.list).map((f) => f.id));
    const stays = (id: ThreadId) => this.kept.has(id) && drawn.has(id);
    s.rows = this.order.filter((id) => now.has(id) || stays(id)).map((id) => (stays(id) ? drawn.get(id)! : this.box.get(id)!));
    this.emit({ type: 'rows', list: s.list, stamp: s.stamp, rows: s.rows, complete: isBundleList(s.list), asked: false });
  }

  // ---- inside ----

  private begin(): void {
    if (this.busy) throw new Error('two requests were with Gmail at once');
    this.busy = true;
  }

  private drawn(id: ThreadId): boolean {
    return !!this.shown?.rows.some((r) => r.id === id);
  }

  /** Gmail loads a list: its rows are fresh, and the reader is left. */
  private load(list: ListKey, stamp: number, asked: boolean): void {
    this.kept.clear();
    if (this.opened !== null) {
      this.opened = null;
      this.emit({ type: 'opened', id: null, asked: false });
    }
    this.shown = { list, stamp, rows: this.query(list) };
    this.emit({ type: 'rows', list, stamp, rows: this.shown.rows, complete: isBundleList(list), asked });
  }

  /** The conversations are not at hand: Gmail loads the inbox when they are all in it, else looks them up by id. */
  private find(ids: readonly ThreadId[], stamp: number): void {
    const inbox = ids.every((id) => this.box.get(id)?.inbox);
    this.load(inbox ? INBOX : byId(ids), stamp, false);
  }

  /** Gmail makes the change, says so (or not), and takes the rows out of its list (or not). */
  private change(cmd: number, op: Op, ids: readonly ThreadId[]): void {
    const changed = ids.filter((id) => !isNoop(op, this.box.get(id)!));
    for (const id of changed) this.box.set(id, applyOp(op, this.box.get(id)!));
    this.did.push({ cmd, op, ids: changed });
    // A star gets no notice from Gmail: the star on the row is all that shows, and there is no Undo for it.
    const undo = op.type !== 'star';
    // Undo sends the opposite change for the conversations the action named, whether or not it changed them.
    this.last = undo ? { cmd, op, ids: [...ids], at: this.sched.now } : null;
    for (const id of changed) if (this.chance(this.habits.keptRow)) this.kept.add(id);
    // 'told' comes before anything that shows what the change did.
    this.emit({ type: 'told', cmd });
    // Gmail leaves an email it has just archived or deleted.
    if ((op.type === 'archive' || op.type === 'trash') && this.opened !== null && ids.includes(this.opened)) this.leave(false);
    if (this.chance(this.habits.noNotice)) this.sched.after(PATIENCE, () => this.emit({ type: 'silent', cmd }));
    else this.sched.after(undo ? this.between(250, 1800) : this.between(20, 200), () => this.emit({ type: 'acked', cmd, undo }));
    this.sched.after(this.between(800, 1100), () => this.redraw());
  }

  /** The reader closes, and the list is on the page again. */
  private leave(asked: boolean): void {
    this.opened = null;
    this.emit({ type: 'opened', id: null, asked });
    if (!this.split) this.redraw();
  }

  private markRead(id: ThreadId): void {
    const f = this.box.get(id);
    if (this.opened !== id || !f?.unread || !this.quiet(id)) return;
    this.box.set(id, { ...f, unread: false });
    this.self(id, { type: 'read', on: true });
    this.redraw();
  }

  /** Gmail shows a change from outside by itself, a little later, or not until the list is loaded again. */
  private later(p: number): void {
    if (this.chance(p)) this.sched.after(this.between(100, 2000), () => this.redraw());
  }

  private chance(p: number): boolean {
    return p > 0 && this.rand() < p;
  }

  private between(lo: number, hi: number): number {
    return lo + Math.floor(this.rand() * (hi - lo));
  }
}
