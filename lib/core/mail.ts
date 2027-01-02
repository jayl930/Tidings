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
 *
 * A change Gmail was told of is settled by such a row and by nothing else.
 * When its command is given up or tried again before any row has shown the
 * conversation, the change goes off the screen but stays as a doubt:
 * Gmail may have made it. Until a row says, whatever is about the same
 * thing is told to Gmail all the same, also what would change nothing as
 * far as we know.
 *
 * What was last seen can also be behind Gmail with nothing to tell of it:
 * the mail was changed somewhere else. So when each conversation was last
 * looked at is kept too, and a change of the user's is only taken for made
 * already on the strength of a look since its key was pressed (`vouched`).
 * (By a row, or by the inbox read in full. What a conversation opened by its
 * id says of itself is at times how it was before the last change, and Gmail
 * was never told what is taken for made: the change would be lost.)
 * And two things say that a look from before them is not to be gone by:
 * Gmail could not be told of a change (`refused`: it may well be that way
 * already), and Gmail's own Undo took back something of which nobody here
 * knows what it was (`shaken`).
 */
import { applyOp, aspect, isNoop, verdict } from './ops';
import { isSearch } from './home';
import { Kept } from './kept';
import { fitOrder, mergeOrder, stayed } from './order';
import { BY_ID, INBOX, type Evidence, type Facts, type ListKey, type Op, type ThreadId, type ViewKey } from './types';

interface Change {
  /** The command it belongs to. 0: a change Gmail made by itself, or may have made (a doubt). */
  cmd: number;
  op: Op;
  /** When Gmail was told (the counter's value); null while it has not been. */
  at: number | null;
  /**
   * Gmail was told of it, for a command that is off since, and no look has
   * shown whether Gmail made it. Not on screen: the conversation shows as
   * it was last seen. But how it is in that respect is not known. 'up': the
   * same, for what Gmail may do by itself to an email it has up.
   */
  doubt?: true | 'up';
  /** The user reads it, and Gmail was to mark it by itself: where it did not, it is told (Commands.evidence), if this says that no other message has come into it since. */
  read?: () => boolean;
}

interface Rec {
  seen: Facts;
  /** When `seen` is from (the counter's value): what is older than this says nothing more of it. */
  seenAt: number;
  /** When a row of it last showed how it is. */
  rowAt: number;
  /** When it was last shown which labels it has and whether it is in Trash: by a row, or by a look at the conversation itself. */
  selfAt: number;
  /** When it was last shown whether it is in the inbox: by a row, or by the inbox read in full without it, or by a look at the conversation itself. */
  placeAt: number;
  /** The same, but by no look at the conversation itself: what its head says of that can be old. */
  listAt: number;
  /** When it was last seen to have left the inbox. 0: it never was. */
  leftAt: number;
  /** When a look last showed it otherwise than the one before (the counter's value as that came in), or for the first time. */
  otherAt: number;
  /** In the order the user made them. */
  changes: Change[];
  /** When Gmail last could not be told of a change to a thing, by that thing (`aspect`). */
  refusedAt?: Map<string, number>;
}

/** What a look says of a conversation that a search can go by, in one form. */
const says = (f: Facts): string => JSON.stringify([f.inbox, !!f.trash, f.unread, f.starred && (f.star ?? ''), f.attachment, f.labels]);

const apply = (f: Facts, c: Change) => applyOp(c.op, f);
/** On top of what was last seen: every change but a doubt. */
const stands = (c: Change) => !c.doubt;
/** What a real row can show: every change. */
const any = () => true;
/** What the inbox read without it can show: that it is not there. */
const place = (c: Change) => aspect(c.op) === 'place';
/** What a look at the conversation itself, by its id, can show. */
const itself = (c: Change) => place(c) || c.op.type === 'label';

export class Mail {
  private recs = new Map<ThreadId, Rec>();
  /** When Gmail was last told of a change to each of them, also of those nobody here knows. */
  private toldAt = new Map<ThreadId, number>();
  private order: ThreadId[] = [];
  /**
   * Conversations known by nothing but a look at themselves: no list has shown
   * one yet, so where it stands among the others nobody knows. They are at the
   * end of the order until the inbox shows them, or was read in full.
   */
  private adrift = new Set<ThreadId>();
  /**
   * Conversations nobody in this tab has told of: they are as the inbox was
   * noted the last time, and stand where they stood then (`place`), until a
   * page of the inbox or a search shows them, or shows that they are gone.
   */
  private noted = new Set<ThreadId>();
  /** Those of them that a page of the inbox has no row of, where it should have had one. */
  private missed: ThreadId[] = [];
  /** Those a page of the inbox has shown. (The others were found by a search, or are known by a look at themselves.) */
  private paged = new Set<ThreadId>();
  /** A page of the inbox has shown it, not only a search. */
  isPaged = (id: ThreadId): boolean => this.paged.has(id);
  /** When a list of the inbox last had a conversation above others that it was not above before. */
  private rose = new Map<ThreadId, number>();
  private clock = 0;
  /** What was seen up to here may not be so any more, of any mail (`shaken`). */
  private shakenAt = 0;

  /** What Gmail was told up to here its server knows of by now, and so does a search (`serves`). */
  private served = Infinity;
  /** Raised by everything in here that changes what is known of the mail (see `rev`). */
  private changed = 0;
  private lists = new Map<ViewKey, Kept<ThreadId[]>>();
  private known = new Kept<readonly string[]>();

  /** `inView(view, facts)`: the conversation belongs on that screen of ours. `by`: what that goes by besides, the same one for as long as it says the same. */
  constructor(
    private inView: (view: ViewKey, f: Facts) => boolean,
    private by: () => unknown = () => null,
  ) {}

  /** Another number each time anything that is known of the mail has changed. (For what is worked out from it: kept.ts.) */
  get rev(): number {
    return this.changed;
  }

  /** What Gmail was told up to the number `to` of the counter its server knows of by now. */
  serves(to: number): void {
    if (to === this.served) return;
    this.served = to;
    this.changed++;
  }

  /** The next number of the one counter: for a request as it is made, for a change as it reaches Gmail. */
  tick(): number {
    return ++this.clock;
  }

  /** The number the counter stands at: whatever is seen after this moment is from a higher one. */
  now(): number {
    return this.clock;
  }

  // ---- what is known ----

  has(id: ThreadId): boolean {
    return this.recs.has(id);
  }

  /** The conversation as the screen shows it: every change of the user's on top of what Gmail showed. */
  shown(id: ThreadId): Facts | undefined {
    const r = this.recs.get(id);
    return r && (r.changes.length ? r.changes.filter(stands).reduce(apply, r.seen) : r.seen);
  }

  /**
   * The conversation as Gmail has it, as far as we can tell: only the changes
   * Gmail was told of. `without` leaves one command's own change out.
   */
  believed(id: ThreadId, without?: number): Facts | undefined {
    const r = this.recs.get(id);
    return r && r.changes.filter(stands).reduce((f, c) => (c.at === null || c.cmd === without ? f : applyOp(c.op, f)), r.seen);
  }

  /**
   * Gmail was to change this by itself (see byGmail), or was told to for a
   * command that is off since (see drop), and no look has shown yet whether
   * it did: how the conversation is in that respect is not known.
   */
  unsure(id: ThreadId, op: Op): boolean {
    return !!this.recs.get(id)?.changes.some((c) => c.cmd === 0 && aspect(c.op) === aspect(op));
  }

  /** Gmail may have changed this without our knowing: it was told to, for a command that is off since (see drop). */
  doubted(id: ThreadId, op: Op): boolean {
    return !!this.recs.get(id)?.changes.some((c) => c.doubt && aspect(c.op) === aspect(op));
  }

  /**
   * That `op` changes nothing (see `believed`) rests on more than what was
   * seen before `since`: a look after that showed the conversation, or a
   * change to the same thing Gmail was told of stands. Only a row of its own
   * shows that, and that it is out of the inbox also the inbox read in full.
   * And neither counts from before Gmail could not be told of a change to
   * that same thing, or before its Undo took back what nobody here knows.
   *
   * A look at the conversation itself, by its id, does not count: the chips
   * in its head say at times where it was, and which labels it had, before
   * the last change to it (made on another device, or by a new reply). Gmail
   * told once more what it has already does no harm: it archives and deletes
   * what is archived and deleted, and a label is only pressed where Gmail's
   * own menu says that it is not as asked. `refused`: there it said so, and
   * Gmail was not told. Its menu and its chips say the same then, and for a
   * label that is enough: a look at the conversation after `refused` counts.
   */
  vouched(id: ThreadId, op: Op, since: number, refused?: number): boolean {
    const r = this.recs.get(id);
    if (!r) return false;
    const from = Math.max(this.shakenAt, r.refusedAt?.get(aspect(op)) ?? 0);
    if (r.changes.some((c) => stands(c) && c.at !== null && c.at > from && aspect(c.op) === aspect(op))) return true;
    if (op.type === 'label' && refused !== undefined && r.selfAt > Math.max(refused, from)) return true;
    return (op.type === 'archive' ? r.listAt : r.rowAt) > Math.max(since, from);
  }

  /**
   * Asked for by the user, `op` is a change to this conversation. So is "mark
   * as unread" for one that shows as unread and may be read in Gmail by now:
   * an email that is up, or was a moment ago (Core.isUp).
   */
  changes(id: ThreadId, op: Op): boolean {
    const f = this.shown(id);
    return !!f && (!isNoop(op, f) || (op.type === 'read' && !op.on && this.recs.get(id)!.changes.some((c) => c.doubt === 'up')));
  }

  /** When a look last showed how the conversation is in what `op` changes (the counter's value). 0: none did. */
  lookedAt(id: ThreadId, op: Op): number {
    const r = this.recs.get(id);
    if (!r) return 0;
    return op.type === 'archive' ? r.placeAt : op.type === 'read' || op.type === 'star' ? r.rowAt : r.selfAt;
  }

  /** Gmail could not be told of this change to these conversations, just now: what was known of that thing up to here may be out of date. */
  refused(ids: readonly ThreadId[], op: Op): void {
    const at = this.tick();
    this.changed++;
    for (const id of ids) {
      const r = this.recs.get(id);
      if (r) (r.refusedAt ??= new Map()).set(aspect(op), at);
    }
  }

  /** Gmail's own Undo has taken back something, just now, and what it was only Gmail knows: mail seen to leave the inbox a moment ago may be back in it. */
  shaken(): void {
    this.shakenAt = this.tick();
    this.changed++;
  }

  /** Where it stands among the others is not known: no list has shown it yet. */
  isAdrift(id: ThreadId): boolean {
    return this.adrift.has(id);
  }

  /** Such a one is not looked at any more. Never changed here, it is as unknown again as it was before. */
  letGo(id: ThreadId): void {
    const r = this.recs.get(id);
    if (!r || !this.adrift.has(id) || r.changes.some((c) => c.cmd) || this.toldAt.has(id)) return;
    this.changed++;
    this.adrift.delete(id);
    this.recs.delete(id);
    this.order = this.order.filter((x) => x !== id);
  }

  /** All that is known of it, and where it stands, is what was noted the last time (`place`). */
  isNoted(id: ThreadId): boolean {
    return this.noted.has(id);
  }

  /**
   * These rows of the note of the last time, in its order, stand below `after`,
   * a row that Gmail's first page has now. One that is known keeps what is
   * known of it. No look has shown any of the others: nothing is taken for
   * made on the strength of what is said of them. Returns those nobody knew.
   */
  place(rows: readonly Facts[], after: ThreadId): ThreadId[] {
    const came: ThreadId[] = [];
    this.changed++;
    for (const f of rows) {
      if (this.recs.has(f.id) && !this.adrift.delete(f.id)) continue;
      if (!this.recs.has(f.id)) {
        came.push(f.id);
        this.recs.set(f.id, { seen: f, seenAt: 0, rowAt: 0, selfAt: 0, placeAt: 0, listAt: 0, leftAt: 0, otherAt: 0, changes: [] });
      }
      this.noted.add(f.id);
    }
    const known = this.order.filter((id) => !this.adrift.has(id) && !this.noted.has(id));
    this.order = [...mergeOrder(known, [after, ...rows.map((f) => f.id)]), ...this.adrift];
    return came;
  }

  /** The noted ones a page has shown to be gone from their place, once. */
  strays(): ThreadId[] {
    return this.missed.splice(0).filter((id) => this.noted.has(id));
  }

  /** Such a one is not gone by any more. `up`: the user has it before them: only its place is not known. True: nothing is known of it now. */
  unplace(id: ThreadId, up: boolean): boolean {
    const r = this.recs.get(id);
    if (!r || !this.noted.delete(id)) return false;
    this.changed++;
    // (Changed here, it is as any other that was seen a while ago: the inbox read in full tells.)
    if (!up && (r.changes.some((c) => c.cmd) || this.toldAt.has(id))) return false;
    this.order = this.order.filter((x) => x !== id);
    if (up) this.adrift.add(id), this.order.push(id);
    else this.recs.delete(id);
    return !up;
  }

  /** Every conversation we know of, wherever it is, newest first. */
  all(): readonly ThreadId[] {
    return this.order;
  }

  /**
   * More is known of the conversation than a search asked for at `stamp`
   * can show: a row or a look since then says how it is, or a change of
   * the user's stands that Gmail was told of after it, or not yet.
   */
  newer(id: ThreadId, stamp: number): boolean {
    const r = this.recs.get(id);
    return !!r && (Math.max(r.rowAt, r.selfAt) > stamp || r.changes.some((c) => stands(c) && (c.at === null || c.at > stamp)));
  }

  /** The user changed where it is or which labels it has, and a search asked for at `stamp` cannot show it: Gmail was told of it after that, or not yet. */
  touched(id: ThreadId, stamp: number): boolean {
    return !!this.recs.get(id)?.changes.some((c) => stands(c) && (c.at === null || c.at > stamp) && c.op.type !== 'read' && c.op.type !== 'star');
  }

  /** The conversation is not as it was at `stamp`, as far as is known: a look since then showed something new of it, or a change of the user's stands that Gmail was told of since, or not yet. */
  otherSince(id: ThreadId, stamp: number): boolean {
    const r = this.recs.get(id);
    return !!r && (r.otherAt > stamp || r.changes.some((c) => stands(c) && (c.at === null || c.at > stamp)));
  }

  /** Gmail was told of a change to it after `stamp`. */
  toldSince(id: ThreadId, stamp: number): boolean {
    return (this.toldAt.get(id) ?? 0) > stamp;
  }

  /** Gmail was told of a change to it that its server may not know of yet: a search may have it as it was before. */
  unheard(id: ThreadId): boolean {
    return this.toldSince(id, this.served);
  }

  /** It has come up in the inbox, or into it, since the request with the number `stamp`: it got a new message, or is new. */
  roseSince(id: ThreadId, stamp: number): boolean {
    return (this.rose.get(id) ?? -1) >= stamp;
  }

  /** It was seen to leave the inbox after `stamp`. */
  leftSince(id: ThreadId, stamp: number): boolean {
    return (this.recs.get(id)?.leftAt ?? 0) > stamp;
  }

  /** The conversations on the screen `view`, newest first. */
  list(view: ViewKey): readonly ThreadId[] {
    let kept = this.lists.get(view);
    if (!kept) this.lists.set(view, (kept = new Kept()));
    return kept.of([this.changed, this.by()], () =>
      this.order.filter((id) => {
        const f = this.shown(id);
        return !!f && this.inView(view, f);
      }),
    );
  }

  /** Every label that mail we know of has, each once. */
  labels(): readonly string[] {
    return this.known.of([this.changed], () => [...new Set(this.order.flatMap((id) => this.shown(id)!.labels))]);
  }

  // ---- the user's changes ----

  /** A change of the user's, on screen from now on. */
  change(cmd: number, op: Op, ids: readonly ThreadId[]): void {
    this.changed++;
    for (const id of ids) {
      const r = this.recs.get(id);
      if (!r) continue;
      // Kept in the order the user made them, also for a command that is tried again. That is the order of those that
      // still wait: all Gmail was told of comes before them (`told`), also of a later command that has passed this one.
      // (Put before that later one, it was below the opposite change as well, told since: a star taken off and put on
      // again was off the screen for as long as it waited for its second try. Seed "1,backs" of lib/fakepage.)
      const i = r.changes.findIndex((c) => c.at === null && c.cmd > cmd);
      r.changes.splice(i < 0 ? r.changes.length : i, 0, { cmd, op, at: null });
    }
  }

  /**
   * Gmail was told of the command just now, which is about `ids`, `but` not
   * yet about these of them. Returns the number it got. What the user did
   * with Gmail itself while the command waited has a higher number than it,
   * and Gmail has this after that all the same: the changes stand as Gmail
   * got them then, and those that still wait come on top.
   */
  told(cmd: number, ids: readonly ThreadId[], but: readonly ThreadId[] = []): number {
    const at = this.tick();
    const not = new Set(but);
    this.changed++;
    for (const id of ids) {
      const r = this.recs.get(id);
      const i = r ? r.changes.findIndex((c) => c.cmd === cmd) : -1;
      if (!r || i < 0 || not.has(id)) continue;
      for (const c of r.changes) if (c.cmd === cmd) c.at = at;
      this.toldAt.set(id, at);
      const told = r.changes.filter((c) => c.at !== null).sort((a, b) => a.at! - b.at!);
      if (r.changes.findLastIndex((c) => c.at !== null) > i) r.changes = [...told, ...r.changes.filter((c) => c.at === null)];
    }
    return at;
  }

  /** Gmail was told of a change to these just now for which there is no command (PageJob, runner.ts). */
  toldOf(ids: readonly ThreadId[]): void {
    const at = this.tick();
    this.changed++;
    for (const id of ids) this.toldAt.set(id, at);
  }

  /**
   * A change Gmail makes by itself, just now: an email it opens becomes
   * read. It is on screen from now on like a change Gmail was told of, with
   * no command behind it: the next fresh look at the conversation says how
   * it is. It comes after what Gmail was told before, and before what Gmail
   * has yet to be told: those changes of the user's still come on top. A
   * doubt about that same thing is settled by it. `perhaps`: it makes it now,
   * some seconds from now, or not at all (the user's own setting in Gmail says
   * when an email counts as read). That is a doubt: not on screen, and settled
   * by the next fresh look.
   */
  byGmail(id: ThreadId, op: Op, how?: 'perhaps' | (() => boolean)): void {
    const r = this.recs.get(id);
    if (!r) return;
    this.changed++;
    r.changes = r.changes.filter((c) => !c.doubt || aspect(c.op) !== aspect(op));
    const told = r.changes.filter((c) => c.at !== null);
    const now = told.filter(stands).reduce(apply, r.seen);
    if (applyOp(op, now) === now) return;
    r.changes.splice(told.length, 0, { cmd: 0, op, at: this.tick(), ...(how === 'perhaps' ? { doubt: 'up' } : how && { read: how }) });
  }

  /**
   * The command is off for these conversations: cancelled, failed, or about to
   * be tried again. They show as they were last seen. Where Gmail was told and
   * no look has shown the conversation since, the change stays as a doubt:
   * Gmail may have made it all the same.
   */
  drop(cmd: number, ids: readonly ThreadId[]): void {
    this.changed++;
    for (const id of ids) {
      const r = this.recs.get(id);
      if (!r?.changes.some((c) => c.cmd === cmd)) continue;
      r.changes = r.changes.filter((c) => c.cmd !== cmd || c.at !== null);
      for (const c of r.changes) {
        if (c.cmd !== cmd) continue;
        c.cmd = 0;
        c.doubt = true;
      }
    }
  }

  // ---- what Gmail shows ----

  /**
   * Rows Gmail shows, in Gmail's order. `stamp` is that of the request that
   * loaded them (from tick): what Gmail was told after it, they do not
   * show. `loaded`: Gmail loaded them just now, so they are newer than
   * anything known, whatever came in while the request was on its way.
   * Otherwise they are a list that has stood since then, and a row may be
   * as old as `stamp`. `complete`, said of the inbox: these are all its
   * rows, so a conversation that is not among them is not in the inbox. Of
   * any other rows nothing is made here of what they leave out. A
   * conversation looked up by its id says where it is and which labels it
   * has: the rest of what is known of it stays as it was. And where a row of
   * it came while that look was on its way, the row stands: the look is of
   * the mail as it was asked for, and its chips are at times older still. (z
   * z: the mail was back in Gmail's list, and gone from ours for 0.9s by what
   * its head said. Seed "3477,paged" of lib/fakepage.) What a search
   * finds says nothing of the order the inbox is in (see fitOrder), and nothing
   * at all of mail that Gmail's server may not know the last change to
   * (`unheard`): archived a moment ago, it is found in the inbox. `after`:
   * what they stand below, for a further page of a search.
   * Returns what the rows prove about the commands Gmail was told of.
   */
  observe(list: ListKey, stamp: number, rows: readonly Facts[], complete: boolean, loaded = false, after: ThreadId | null = null): Evidence[] {
    const out: Evidence[] = [];
    const present = new Set<ThreadId>();
    this.changed++;
    const asOf = loaded ? this.tick() : stamp;
    const known = this.adrift.size ? this.order.filter((id) => !this.adrift.has(id)) : this.order;
    if (list === INBOX && complete) this.adrift.clear(), this.noted.clear();
    for (const { id } of rows) {
      if (!list.startsWith(BY_ID)) this.noted.delete(id);
      if (list === INBOX) this.adrift.delete(id);
      else if (list.startsWith(BY_ID) && !this.recs.has(id)) this.adrift.add(id);
    }
    for (const f of rows) {
      present.add(f.id);
      if (isSearch(list) && this.unheard(f.id)) continue;
      const r = list.startsWith(BY_ID) ? this.recs.get(f.id) : undefined;
      if (!r) this.see(f, stamp, asOf, out);
      else if (r.rowAt > stamp) continue;
      else this.see({ ...r.seen, inbox: f.inbox, trash: f.trash, labels: f.labels, labelColors: { ...r.seen.labelColors, ...f.labelColors } }, stamp, asOf, out, itself);
    }
    // The inbox, read in full, speaks for every conversation: it is in it or it is not.
    if (list === INBOX && complete) for (const [id, r] of this.recs) if (!present.has(id)) this.gone(r, stamp, asOf, out);
    const seen = rows.map((f) => f.id).filter((id) => this.recs.has(id) && !this.adrift.has(id));
    if (after !== null && !present.has(after)) seen.unshift(after);
    if (list === INBOX) {
      // (Those below the last one that is known are no newer than it: more of the inbox was read.)
      const stays = stayed(seen, new Map(known.map((id, i) => [id, i])));
      const last = seen.findLastIndex((id) => stays.has(id));
      seen.forEach((id, i) => i < last && !stays.has(id) && this.rose.set(id, this.clock));
    }
    const left = (id: ThreadId): boolean => this.paged.has(id) && !!this.recs.get(id)?.leftAt;
    this.order = isSearch(list) ? fitOrder(known, seen, (id) => !!this.recs.get(id)?.seen.inbox, left) : mergeOrder(known, seen, left);
    if (list === INBOX) for (const id of seen) this.paged.add(id);
    // (A page has all that stands between its first row and its last.)
    if (list === INBOX && this.noted.size && seen.length) {
      const [from, to] = [seen[0]!, seen.at(-1)!].map((id) => this.order.indexOf(id));
      this.missed.push(...this.order.slice(from, to).filter((id) => this.noted.has(id)));
    }
    this.order.push(...this.adrift);
    return out;
  }

  /**
   * Gmail took these conversations out of the inbox it has on show, at
   * `stamp`: each is out of the inbox, as when the whole inbox was read
   * without it. Returns what that proves.
   */
  left(ids: readonly ThreadId[], stamp: number): Evidence[] {
    const out: Evidence[] = [];
    this.changed++;
    for (const id of ids) {
      const r = this.recs.get(id);
      if (r) this.gone(r, stamp, stamp, out);
    }
    return out;
  }

  /**
   * A row that shows what Gmail was told before `stamp`, and is from
   * `asOf`. `can`: the changes this row is able to show (all of them, for
   * a real row).
   */
  private see(f: Facts, stamp: number, asOf: number, out: Evidence[], can: (c: Change) => boolean = any): void {
    const r = this.recs.get(f.id);
    if (!r) {
      this.recs.set(f.id, { seen: f, seenAt: asOf, rowAt: asOf, selfAt: asOf, placeAt: asOf, listAt: asOf, leftAt: 0, otherAt: this.clock, changes: [] });
      return;
    }
    if (asOf < r.seenAt) return; // older than what we have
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
      // No command stands behind a change Gmail made by itself: nothing to prove, but that the user has read it, and has not changed that since.
      else if (c.cmd || (!ok && c.read?.() && !r.changes.some((x) => !judged.includes(x) && aspect(x.op) === aspect(c.op)))) out.push({ cmd: c.cmd, id: f.id, ok });
    }
    if (r.seen.inbox && !f.inbox) r.leftAt = asOf;
    if (says(r.seen) !== says(f)) r.otherAt = this.clock;
    r.seen = f;
    r.seenAt = r.placeAt = asOf;
    if (can !== itself) r.listAt = asOf;
    if (can !== place) r.selfAt = asOf;
    if (can === any) r.rowAt = asOf;
    if (judged.length) r.changes = r.changes.filter((c) => !judged.includes(c) || unseen.includes(c));
  }

  /**
   * The inbox, read in full at `stamp`, does not hold the conversation. All
   * that says is "not in the inbox". No row is there to show its labels,
   * its star or whether it is read, and it does not say whether the
   * conversation is in Trash: changes to those stay unproven until the
   * conversation itself is looked at.
   */
  private gone(r: Rec, stamp: number, asOf: number, out: Evidence[]): void {
    // Known to be out, and nothing to judge.
    if (!r.seen.inbox && !r.changes.some((c) => c.at !== null && c.at < stamp && place(c))) {
      r.placeAt = Math.max(r.placeAt, asOf);
      r.listAt = Math.max(r.listAt, asOf);
      return;
    }
    // Seen in the inbox, or told since to be there or in Trash, it is archived or deleted now, there is no telling which. Else it is where it was seen.
    const was = r.seen.inbox || r.changes.some((c) => c.at !== null && c.at < stamp && place(c) && c.op.type !== 'archive');
    this.see({ ...r.seen, inbox: false, ...(was && { trash: undefined }) }, stamp, asOf, out, place);
  }
}
