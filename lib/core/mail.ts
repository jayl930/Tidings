/**
 * The mail as Tidings knows it: what Gmail's lists last showed of each
 * conversation, plus the changes the user has made since. What is on screen
 * is always "seen, with the changes on top": one computation, no timers.
 *
 * Old news must not undo a change. Gmail keeps an archived row in its list
 * for a second or three, at times for good, still looking as it did. So
 * each request to Gmail and each change that reaches Gmail gets a number
 * from one counter (`tick`). A row read before Gmail was told of a change
 * says nothing about that change: the change stays on top of it. A row
 * read after it is the truth: the change is dropped, and whether the row
 * shows it is the proof that Gmail did it, or that it did not.
 */
import { applyOp, aspect, verdict } from './ops';
import { mergeOrder } from './order';
import { INBOX, type Evidence, type Facts, type ListKey, type Op, type ThreadId, type ViewKey } from './types';

interface Change {
  cmd: number;
  op: Op;
  /** When Gmail was told (the counter's value); null while it has not been. */
  at: number | null;
}

interface Rec {
  seen: Facts;
  /** The number of the read that showed `seen`. */
  seenAt: number;
  /** In the order the user made them. */
  changes: Change[];
}

const apply = (f: Facts, c: Change) => applyOp(c.op, f);

export class Mail {
  private recs = new Map<ThreadId, Rec>();
  private order: ThreadId[] = [];
  /** The conversations each of Gmail's lists held when last read in full. */
  private members = new Map<ListKey, Set<ThreadId>>();
  private clock = 0;
  /** A conversation left a bundle's list for no reason we know: only the inbox itself can tell what happened. */
  doubt = false;

  /**
   * `inView(list, facts)`: the conversation belongs in that list of Gmail's.
   * `known(list)`: a list whose rules inView knows. Of any other list the
   * rows are taken as they are, and nothing is made of what it does not hold.
   */
  constructor(
    private inView: (list: ViewKey, f: Facts) => boolean,
    private known: (list: ListKey) => boolean = () => true,
  ) {}

  /** The next number of the one counter: for a request as it is made, for a change as it reaches Gmail. */
  tick(): number {
    return ++this.clock;
  }

  // ---- what is known ----

  has(id: ThreadId): boolean {
    return this.recs.has(id);
  }

  /** The conversation as the screen shows it: every change of the user's on top of what Gmail showed. */
  shown(id: ThreadId): Facts | undefined {
    const r = this.recs.get(id);
    return r && r.changes.reduce(apply, r.seen);
  }

  /**
   * The conversation as Gmail has it, as far as we can tell: only the changes
   * Gmail was told of. `without` leaves one command's own change out.
   */
  believed(id: ThreadId, without?: number): Facts | undefined {
    const r = this.recs.get(id);
    return r && r.changes.reduce((f, c) => (c.at === null || c.cmd === without ? f : applyOp(c.op, f)), r.seen);
  }

  /** The conversations on the screen `view`, newest first. */
  list(view: ViewKey): ThreadId[] {
    return this.order.filter((id) => {
      const f = this.shown(id);
      return !!f && this.inView(view, f);
    });
  }

  // ---- the user's changes ----

  /** A change of the user's, on screen from now on. */
  change(cmd: number, op: Op, ids: readonly ThreadId[]): void {
    for (const id of ids) {
      const r = this.recs.get(id);
      if (!r) continue;
      // Kept in the order the user made them, also for a command that is tried again.
      const i = r.changes.findIndex((c) => c.cmd > cmd);
      r.changes.splice(i < 0 ? r.changes.length : i, 0, { cmd, op, at: null });
    }
  }

  /** Gmail was told of the command just now. Returns the number it got. */
  told(cmd: number): number {
    const at = this.tick();
    for (const r of this.recs.values()) for (const c of r.changes) if (c.cmd === cmd) c.at = at;
    return at;
  }

  /** The command is off: cancelled, or failed. Its conversations show as Gmail has them. */
  drop(cmd: number): void {
    for (const r of this.recs.values()) if (r.changes.some((c) => c.cmd === cmd)) r.changes = r.changes.filter((c) => c.cmd !== cmd);
  }

  // ---- what Gmail shows ----

  /**
   * The rows of one of Gmail's lists, in Gmail's order. `stamp` is that of
   * the request that loaded the list (from tick). `complete`: these are all
   * the list has, so a conversation that is not among them is not in it.
   * Returns what the rows prove about the commands Gmail was told of.
   */
  observe(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean): Evidence[] {
    const out: Evidence[] = [];
    const present = new Set<ThreadId>();
    for (const f of rows) {
      present.add(f.id);
      this.see(f, stamp, out);
    }
    if (this.known(list)) {
      const before = this.members.get(list);
      if (complete) {
        for (const [id, r] of this.recs) {
          if (present.has(id) || stamp < r.seenAt) continue;
          // The inbox, read in full, speaks for every conversation: it is in it or it is not.
          if (list === INBOX) this.gone(r, stamp, out);
          else if (before?.has(id)) this.left(list, r, stamp);
        }
        this.members.set(list, present);
      } else if (before) for (const id of present) before.add(id);
      else this.members.set(list, present);
    }
    this.order = mergeOrder(
      this.order,
      rows.map((f) => f.id),
    );
    return out;
  }

  /** A row, read at `stamp`. `can`: the changes this row is able to show (all of them, for a real row). */
  private see(f: Facts, stamp: number, out: Evidence[], can: (c: Change) => boolean = () => true): void {
    const r = this.recs.get(f.id);
    if (!r) {
      this.recs.set(f.id, { seen: f, seenAt: stamp, changes: [] });
      return;
    }
    if (stamp < r.seenAt) return; // older than what we have
    // Gmail had not been told of the rest when this was read: the row is old news for those, and they stay on top.
    const judged = r.changes.filter((c) => c.at !== null && c.at < stamp && can(c));
    const settled = new Set<string>();
    /** Told, and this look cannot show whether Gmail did it: they stay on top as well. */
    const unseen: Change[] = [];
    for (const c of judged.slice().reverse()) {
      // The last change to a thing decides how it looks: an earlier one no longer matters, and is not held against anyone.
      const last = !settled.has(aspect(c.op));
      settled.add(aspect(c.op));
      const ok = last ? verdict(c.op, f) : true;
      if (ok === null) unseen.push(c);
      else out.push({ cmd: c.cmd, id: f.id, ok });
    }
    r.seen = f;
    r.seenAt = stamp;
    if (judged.length) r.changes = r.changes.filter((c) => !judged.includes(c) || unseen.includes(c));
  }

  /**
   * The inbox, read in full at `stamp`, does not hold the conversation. All
   * that says is "not in the inbox". No row is there to show its labels,
   * its star or whether it is read, and it does not say whether the
   * conversation is in Trash: changes to those stay unproven until the
   * conversation itself is looked at.
   */
  private gone(r: Rec, stamp: number, out: Evidence[]): void {
    const place = (c: Change) => aspect(c.op) === 'place';
    if (!r.seen.inbox && !r.changes.some((c) => c.at !== null && c.at < stamp && place(c))) return; // known to be out, and nothing to judge
    // It has been in the inbox since it was last seen, or was told to be, and is not now: archived or deleted, there is no telling which.
    this.see({ ...r.seen, inbox: false, trash: undefined }, stamp, out, place);
  }

  /**
   * A bundle's list, read in full at `stamp`, no longer holds a conversation
   * it held. A bundle's list cannot say why: out of the inbox, or only out
   * of the bundle. So it proves nothing, and all it can do is raise a doubt.
   */
  private left(list: ListKey, r: Rec, stamp: number): void {
    const told = r.changes.filter((c) => c.at !== null);
    // Out as Gmail was told to make it, before the list was loaded or since (Gmail took the row out by itself): nothing new.
    if (!this.inView(list, told.filter((c) => c.at! < stamp).reduce(apply, r.seen))) return;
    if (!this.inView(list, told.reduce(apply, r.seen))) return;
    // Not ours: changed somewhere else (another device, a filter). Archived, or only its label taken off: a
    // guess would be acted on. It stays as it is until the inbox has been read.
    this.doubt = true;
  }
}
