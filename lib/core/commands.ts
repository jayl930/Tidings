/**
 * The queue of what Gmail still has to be told, and what became of each
 * command. A command names its conversations by id from the start: nothing
 * here depends on where Gmail's cursor is or on what is ticked.
 *
 * Gmail is told one command at a time, oldest first. Commands for the same
 * conversation go strictly one after the other: the next one waits until
 * the one before is over, so that each has its own proof and Gmail never
 * gets two changes to one conversation mixed up.
 *
 * A command for several conversations goes in one go where Gmail can be
 * told about all of them at once, and else in parts: rows Gmail kept
 * together, any other conversation by itself (runner.ts). The next part
 * goes once Gmail has shown that it made the one before. What is `proven`
 * is done with: it is not told again, and it stays made when the rest can
 * not be done.
 */
import type { Mail } from './mail';
import { applyOp, aspect, inverse, isNoop } from './ops';
import type { Command, Evidence, Labelled, Op, ThreadId } from './types';

/** How many times Gmail is told before a command is given up. */
export const MAX_TRIES = 2;
/** And before mail that was unread is left read: nobody would be told of that. */
export const MEND_TRIES = 6;
/** How many reads of the inbox that do not show its mail a command is waited with before it is given up for good (`recheck`). */
export const MAX_READS = 4;

const READ: Op = { type: 'read', on: true };
const UNREAD: Op = { type: 'read', on: false };

const over = (c: Command) => c.state === 'done' || c.state === 'failed' || c.state === 'cancelled';
/** A look at a conversation by its id tells whether this change was made. */
const tells = (c: Command) => c.op.type !== 'read' && c.op.type !== 'star';
/** Gmail was told about these, and has yet to show that it made the change. */
const due = (c: Command) => c.ids.filter((id) => !c.later.includes(id) && !c.proven.includes(id));

export class Commands {
  private all = new Map<number, Command>();
  /** Those not over yet, oldest first. */
  private live: Command[] = [];
  private seq = 0;
  /** The user's commands that z can still take back, oldest first. */
  private undoable: number[] = [];
  /** The last command Gmail was told: the only one Gmail's own Undo is for. */
  lastTold: number | null = null;
  /** Commands that could not be done, for the notice. Whoever shows them takes them out. */
  failures: Command[] = [];
  /** Changes of a label that were made, for the label log. Whoever writes them down takes them out. */
  labelled: Labelled[] = [];
  /**
   * Mail that was unread and was opened behind our list: it is to be unread
   * again. Where a change of the user's to that same thing still waits in
   * the queue, that one decides, and is named here: only when nothing comes
   * of it the mail is made unread again.
   */
  private owed = new Map<ThreadId, Command | null>();
  /** Those of them that came up for the user, who went on before they had seen them. */
  private passed = new Set<ThreadId>();
  /**
   * A "mark as unread" of the user's that Gmail was told and has not
   * answered, and the mail of it that was opened behind our list since: Gmail
   * has that as read by now, whatever it made of the change. So nothing but
   * the mail being unread again shows that it is as the key asked.
   */
  private spoiled: [Command, ThreadId][] = [];

  /** Mail that a look has shown not to be as a command has it, while that is still to be looked at for others (`others`). */
  private amiss: [Command, ThreadId][] = [];

  constructor(private mail: Mail) {}

  get(id: number): Command | undefined {
    return this.all.get(id);
  }

  /** The commands not over yet, oldest first. */
  open(): Command[] {
    return (this.live = this.live.filter((c) => !over(c)));
  }

  /**
   * A change the user asked for, on the conversations it would change. It is
   * on screen from now on. Null when it would change nothing. What takes a
   * change back (`undoes`) is also for a conversation Gmail may have made
   * that change to without our knowing: there it changes nothing on screen,
   * and Gmail is told all the same. `reading`: the email that is open. Gmail
   * marks it as read whenever it has it up, and may be away from it just now:
   * to that one "mark as unread" always is a change, whatever its row says.
   * (The key did nothing, the email stayed, and was read.)
   */
  add(op: Op, ids: readonly ThreadId[], undoes?: number, reading: ThreadId | null = null): Command | null {
    const isOpen = (id: ThreadId): boolean => id === reading && op.type === 'read' && !op.on;
    const targets = ids.filter((id) => this.mail.changes(id, op) || (undoes !== undefined && this.mail.doubted(id, op)) || isOpen(id));
    if (!targets.length) return null;
    const c = this.join(op, targets, undoes === undefined ? {} : { undoes });
    if (undoes === undefined) this.undoable.push(c.id);
    this.unseenAfter(c);
    return c;
  }

  /** A change of the user's to all of something of which not everything is known yet (clearing.ts): what is known of it, or nothing so far. The rest joins it (`more`). */
  begin(op: Op, ids: readonly ThreadId[]): Command {
    const c = this.join(op, ids.filter((id) => !isNoop(op, this.mail.shown(id)!)), {});
    this.undoable.push(c.id);
    return c;
  }

  /** These join it: Gmail is told of them as of what was left for later, and for z it is all one change. (Not what the user has changed since by itself.) */
  more(c: Command, ids: readonly ThreadId[]): void {
    const fresh = ids.filter((id) => !c.ids.includes(id) && !this.open().some((x) => x.ids.includes(id)));
    if (!fresh.length || !this.isOpen(c)) return;
    c.ids = [...c.ids, ...fresh];
    this.mail.change(c.id, c.op, fresh);
    if (c.state === 'queued') return;
    if (!over(c)) return void (c.later = [...c.later, ...fresh]);
    Object.assign(c, { state: 'queued', tries: 0, told: false, later: [] });
    const at = this.live.findIndex((x) => x.state === 'queued' && x.id > c.id);
    this.live.splice(at < 0 ? this.live.length : at, 0, c);
  }

  /** More can join it: the user has not taken it back, and it did not fail. */
  isOpen(c: Command): boolean {
    return this.undoable.includes(c.id) && c.undoneBy === undefined && c.state !== 'failed' && c.state !== 'cancelled';
  }

  /**
   * A change the user made with Gmail itself (byHand.ts): on screen from now
   * on, and told. It is the newest there is for z, unless it takes one back,
   * or was made before others that were given here since (`stamp`). It is as
   * old as that then: of two of theirs that are told late the later one is the
   * newer (two labels within a moment: z took back the first).
   */
  enter(op: Op, ids: ThreadId[], more: Pick<Command, 'hand' | 'step' | 'only' | 'unnamed' | 'undoes' | 'out'>, stamp = Infinity): Command {
    const c = this.join(op, ids, more);
    this.all.set(c.hand!, c);
    const later = (x: Command): boolean => x.given > stamp || (x.given === stamp && x.hand === undefined);
    const since = this.undoable.findIndex((id) => later(this.all.get(id)!));
    c.given = Math.min(c.given, stamp);
    if (c.undoes === undefined) this.undoable.splice(since < 0 ? this.undoable.length : since, 0, c.id);
    this.start(c, ids);
    this.told(c);
    return c;
  }

  /** The mail of one of those has only now become known. */
  known(c: Command): Command {
    this.mail.change(c.id, c.op, c.ids);
    this.mail.told(c.id, c.ids);
    c.asked = [...c.ids];
    c.last = [...c.ids];
    // (Gmail's notice was there first, so it is done already: this is for the label log.)
    if (c.state === 'done') this.made(c, c.ids);
    return c;
  }

  /** The next z is about this one: it is the newest change there is. */
  isNext(c: Command): boolean {
    return this.undoable.at(-1) === c.id;
  }

  /** z does not come to this one any more. */
  forget(c: Command): void {
    this.undoable = this.undoable.filter((id) => id !== c.id);
  }

  /** z comes to this one once there is nothing else left for it: it is from before all the user did here. */
  undermost(c: Command): void {
    this.forget(c);
    this.undoable.unshift(c.id);
  }

  /** It is not to be made after all, by no word of the user's: nothing is left of it, where Gmail never heard of it. */
  withdraw(c: Command): void {
    if (c.state !== 'queued' || c.heard) return;
    c.state = 'cancelled';
    this.mail.drop(c.id, c.ids);
    this.forget(c);
  }

  /** A z that only Gmail's own Undo can carry out. */
  lone(c: Command): boolean {
    return c.undoes !== undefined && !!this.all.get(c.undoes)?.only;
  }

  /** The mail Gmail's Undo of this change puts back into the inbox, of these: not what was out of it before that (`out`). That shows again as it did before. */
  returned(of: Command, ids: readonly ThreadId[]): ThreadId[] {
    if (of.out) this.mail.drop(of.id, of.out);
    return ids.filter((id) => !of.out?.includes(id));
  }

  /** And that was not on offer (any more): nothing was changed, and the user is told. */
  fail(c: Command): void {
    this.mail.drop(c.id, c.ids);
    c.state = 'failed';
    this.failures.push(c);
  }

  /** A new command, last in the queue, its change on screen. */
  private join(op: Op, ids: ThreadId[], more: Pick<Command, 'undoes' | 'mends' | 'unseen' | 'hand' | 'step' | 'only' | 'unnamed' | 'out'>): Command {
    const c: Command = { id: ++this.seq, op, ids, state: 'queued', given: this.mail.now(), tries: 0, told: false, heard: false, asked: [], later: [], proven: [], ...more };
    this.all.set(c.id, c);
    this.live.push(c);
    this.mail.change(c.id, op, ids);
    return c;
  }

  /**
   * z: the user's last change is taken back. One still waiting in the queue
   * is dropped, and that is all when Gmail never heard of it. Otherwise the
   * opposite change joins the queue, so it reaches Gmail after the one it
   * takes back. Of a command that goes in parts, what Gmail was not told
   * about yet it never will be. Returns the command that was dropped or
   * added, null when there is nothing to take back.
   */
  undo(): Command | null {
    // What was about no mail that is known, and is past taking back: z is for the change before it. Only where there is none that is said.
    let past: Command | null = null;
    for (;;) {
      const id = this.undoable.pop();
      if (id === undefined) return past && this.byGmail(past);
      const c = this.all.get(id)!;
      // One that could not be done left nothing to take back: z goes to the change before it.
      if (c.state === 'cancelled' || c.state === 'failed') continue;
      if (c.only && c.unnamed && !this.isOffered(c)) {
        past ??= c;
        continue;
      }
      if (c.only) return this.byGmail(c);
      // (None of its mail had come to be known: nothing is left of it.)
      if (!c.ids.length) return (c.state = 'cancelled'), c;
      if (c.state === 'queued') {
        c.state = 'cancelled';
        this.mail.drop(c.id, c.ids);
        if (!c.heard) return c;
        // It waited for another try, or for its next part: Gmail may have done part of it.
      } else if (c.later.length) {
        this.mail.drop(c.id, c.later);
        // (On an earlier try it may have been told of them, and have done it.)
        c.ids = c.ids.filter((id) => !c.later.includes(id) || this.mail.doubted(id, c.op));
        c.later = [];
      }
      const back = this.add(inverse(c.op), c.ids, c.id);
      if (back) c.undoneBy = back.id;
      // (And with it what the same press of theirs made.)
      const rest = c.step !== undefined && this.all.get(this.undoable.at(-1) ?? 0)?.step === c.step ? this.undo() : null;
      return back ?? rest ?? (c.state === 'cancelled' ? c : null);
    }
  }

  /** As far as is known Gmail's own Undo for this one can still be pressed. */
  private isOffered(c: Command): boolean {
    return !c.lapsed && this.lastTold === c.id;
  }

  /** What only Gmail's own Undo takes back is to be taken back. */
  private byGmail(c: Command): Command {
    const back = this.join(inverse(c.op), this.returned(c, c.ids), { undoes: c.id });
    c.undoneBy = back.id;
    // Known already: it is said at once, and no row comes back for a moment.
    if (!this.isOffered(c)) this.fail(back);
    return back;
  }

  // ---- telling Gmail ----

  /**
   * The command to tell Gmail next, with the conversations to tell it
   * about (none: it is done without Gmail), and those of its others that
   * are left for later: Gmail's answer says nothing of them. `now` says which of those that are still to be changed Gmail can
   * be told about right now, in one go; a command that cannot go keeps the
   * later ones for its conversations waiting, the others pass it. (Null: it
   * could go, and is kept back. Then only a change to the same thing waits
   * for it.)
   */
  next(now: (c: Command, ids: ThreadId[]) => ThreadId[] | null): [Command, ThreadId[], ThreadId[]] | undefined {
    // Gmail's Undo is there for a moment, and for the last thing Gmail was told: nothing goes before it.
    const lone = this.open().find((c) => c.state === 'queued' && this.lone(c) && this.all.get(c.undoes!)!.state !== 'sent');
    if (lone) return [lone, lone.ids, []];
    const held = new Set<string>();
    for (const c of this.inTurn()) {
      // (Mail that has to be unread again first: what makes it so does not wait for the change that waits for that.)
      if (c.state === 'checking' && this.spoiled.some(([x]) => x === c)) {
        for (const id of c.ids) if (!this.spoils(c, id)) held.add(id);
        continue;
      }
      const same = c.ids.map((id) => `${id} ${aspect(c.op)}`);
      let part: ThreadId[] | null = [];
      if (c.state === 'queued' && !this.lone(c) && ![...c.ids, ...same].some((x) => held.has(x))) {
        const ids = this.targets(c);
        part = ids.length ? now(c, ids) : ids;
        // (Also what is that way already without this: nobody has shown that it stays so, and Gmail is not told of it now.)
        if (!ids.length || part?.length) return [c, part ?? [], ids.length ? c.ids.filter((id) => !part!.includes(id) && !c.proven.includes(id)) : []];
      }
      for (const x of part ? c.ids : same) held.add(x);
    }
    return undefined;
  }

  /**
   * The commands not over yet as they come before one another: what Gmail was
   * told or is being told, also where that passed one that is kept back, and
   * then those that wait. (What the user did with Gmail itself was told the
   * moment they did it, whatever still waited here: what is left to do for a
   * command to the same mail is known only once Gmail has answered that,
   * however long before it the command was given.)
   */
  private inTurn(): Command[] {
    const all = this.open();
    const waits = (c: Command): boolean => c.state === 'queued';
    return [...all.filter((c) => !waits(c)), ...all.filter(waits)];
  }

  /**
   * A command could go this very moment (`now`: Gmail has its mail at hand
   * for it), but for the ones before it to the same mail, and all those
   * wait for is Gmail's word on what it was told. That comes in a moment.
   * `slow`: of this one it does not, and nobody waits for it any more.
   */
  awaits(now: (c: Command, ids: ThreadId[]) => boolean, slow: (c: Command) => boolean): boolean {
    /** The conversations that are held, and whether Gmail's word is all that holds them. */
    const held = new Map<ThreadId, boolean>();
    for (const c of this.inTurn()) {
      if (c.state === 'queued' && c.ids.some((id) => held.has(id))) {
        const ids = this.targets(c);
        // (Nothing is left to do for it: it is over once its turn comes, and holds nothing up.)
        if (!ids.length) continue;
        if (c.ids.every((id) => held.get(id) ?? true) && now(c, ids)) return true;
      }
      const soon = c.state === 'sent' && !slow(c);
      for (const id of c.ids) held.set(id, soon && (held.get(id) ?? true));
    }
    return false;
  }

  /**
   * The conversations the change would still change, as Gmail has them now.
   * Where that is not known, Gmail is told all the same: it was to change
   * the same thing by itself, or no look that is to be gone by has shown the
   * conversation since the key was pressed. The key would have changed something then, so a
   * change before it is off that should have made the difference: Gmail
   * refused that one, and may well have because the mail is not as it was
   * last seen. (Marked read somewhere else, it has no "Mark as read" to
   * press.) So it is after a change to the same thing that it could not be
   * told of, and after its own Undo for what nobody here knows (`vouched`).
   * Nothing waits for such a look: Gmail's answer to this change
   * settles it, or the change is given up like any other. What Gmail has
   * shown to be changed by this very command is done with.
   */
  targets(c: Command): ThreadId[] {
    if (this.vain(c)) return [];
    return c.ids.filter((id) => {
      if (c.proven.includes(id)) return false;
      const f = this.mail.believed(id, c.id);
      return !!f && (!isNoop(c.op, f) || this.mail.unsure(id, c.op) || !this.mail.vouched(id, c.op, c.given, c.balked));
    });
  }

  /**
   * A z that was to take back a change Gmail was never told: there is
   * nothing to take back. However the mail is in Gmail, that was not this
   * change's doing: mail deleted somewhere else stays in Trash.
   */
  private vain(c: Command): boolean {
    const of = c.undoes === undefined ? undefined : this.all.get(c.undoes);
    return of?.state === 'failed' && !of.heard;
  }

  /** The one that makes just this conversation unread, where that is what comes next for it after the change Gmail is being told of. */
  follows(id: ThreadId): Command | null {
    const next = this.open().find((c) => c.state === 'queued' && c.ids.includes(id));
    return next?.op.type === 'read' && !next.op.on && next.ids.length === 1 && this.targets(next).length ? next : null;
  }

  /** Gmail is being told now, about `ids`, and about the rest `later` (from next). */
  start(c: Command, ids: readonly ThreadId[], later: readonly ThreadId[] = []): void {
    c.state = 'running';
    c.begun = this.mail.now();
    c.tries++;
    c.asked = [...ids];
    c.later = [...later];
  }

  /** Telling Gmail did not begin after all: back in the queue as it was. */
  unstart(c: Command): void {
    if (c.state !== 'running') return;
    c.state = 'queued';
    c.tries--;
    c.asked = [];
    c.later = [];
  }

  /**
   * Telling Gmail did not begin, and the user has taken the change back
   * meanwhile: what Gmail was not told it never is. What it made of the
   * parts before is the z's to take back. False: Gmail had heard of these
   * very ones before, and there is no telling what it made of that. (What was
   * to make mail unread again that the user has read since is off all the same.)
   */
  callOff(c: Command): boolean {
    if (c.state !== 'running' || c.undoneBy === undefined || (c.tries > 1 && c.undoneBy !== c.id)) return false;
    this.never(c, this.unmade(c));
    c.asked = [];
    c.later = [];
    c.state = c.ids.length ? 'done' : 'cancelled';
    return true;
  }

  /** The user has taken the change back, and of these Gmail will never hear: nothing is left of it for them. Neither is there anything for the z to do, where Gmail had not heard of them before. */
  private never(c: Command, rest: readonly ThreadId[]): void {
    this.mail.drop(c.id, rest);
    c.ids = c.ids.filter((id) => !rest.includes(id));
    const back = this.all.get(c.undoneBy!);
    if (c.tries > 1 || back?.state !== 'queued') return;
    this.mail.drop(back.id, rest);
    back.ids = back.ids.filter((id) => !rest.includes(id));
    if (!back.ids.length) back.state = 'cancelled';
  }

  /**
   * Gmail could not be told. Where a look since then has shown what was
   * asked for as it should be, that is why, and the command goes on with
   * what is left of it (true). Else a fresh read has to tell.
   *
   * But where Gmail went off by itself before it was told (`left`), there is
   * nothing to find out, and it goes once more at once. With an email up there
   * is no read before that is left, and all that time a change of the user's
   * was not made, or mail nobody had read stayed read. (That is no try of the
   * user's change. Mail that is to be unread again has more of them, and goes
   * at once each other time: runner.ts says what comes in between.)
   */
  refused(c: Command, left = false): boolean {
    // (Then it was no refusal of Gmail's.)
    if (!left) c.balked = c.begun;
    const still = this.targets(c);
    const rest = c.asked.filter((id) => still.includes(id));
    if (rest.length && left && c.mends && c.tries % 2) {
      this.retry(c);
      return true;
    }
    if (rest.length && left && !c.mends && !c.again) {
      c.again = true;
      if (!this.callOff(c)) this.unstart(c);
      return true;
    }
    if (rest.length) {
      // (The change after this one to the same thing is not to go by what this one went by.)
      this.mail.refused(rest, c.op);
      this.check(c);
      return false;
    }
    this.unstart(c);
    return true;
  }

  /**
   * Nothing for Gmail to do. Done, as Gmail has it that way already. But
   * where a z was to take back a change Gmail could not be told, there is
   * nothing to take back, and the z is dropped as if that change had still
   * been waiting. It is not called done: how the mail is in Gmail is not
   * known. It could not be found there, and the read after that may have
   * been cut short.
   */
  skip(c: Command): void {
    c.state = this.vain(c) ? 'cancelled' : 'done';
    // (It is that way because Gmail was told of this very change before, or it was so without us.)
    if (c.heard) this.made(c, this.unmade(c));
    this.mail.drop(c.id, this.unmade(c));
  }

  /** Gmail is known to have made this change to these conversations. */
  private made(c: Command, ids: readonly ThreadId[]): void {
    for (const id of ids) this.relabelled(id, c.op, c.undoes !== undefined);
  }

  /**
   * The user has put a label on this conversation, or taken one off, and
   * Gmail is known to have made it: the mail is known that way by now. Also
   * for whoever hears of a change the user made by Gmail's own means.
   * `undo`: it takes an earlier one back. (Any other change is no news here,
   * and neither is a category, which is no label.)
   */
  relabelled(id: ThreadId, op: Op, undo = false): void {
    const now = op.type === 'label' ? this.mail.believed(id) : undefined;
    if (!now || op.type !== 'label') return;
    const was = applyOp(inverse(op), now);
    if (applyOp(op, was) !== was) this.labelled.push({ id, label: op.label, on: op.on, before: [...was.labels], undo });
  }

  /** The conversation is as the command wants it without the command, as far as is known. (Not known at all: it is not said to be.) */
  private has(id: ThreadId, c: Command): boolean {
    const f = this.mail.believed(id, c.id);
    return !!f && isNoop(c.op, f);
  }

  /** Gmail was told, exactly for the conversations it was started with. `only`: for these of them, and the others are left for later. (Where the user has taken it back meanwhile, for never.) */
  told(c: Command, only?: readonly ThreadId[]): void {
    if (c.state !== 'running') return;
    if (only) {
      const rest = c.asked.filter((id) => !only.includes(id));
      c.asked = [...only];
      if (c.undoneBy === undefined) c.later.push(...rest);
      else this.never(c, rest);
    }
    c.state = 'sent';
    c.told = c.heard = true;
    c.last = [...c.asked];
    // (Not where only Gmail's own Undo takes it back.)
    const had = c.only ? [] : c.asked.filter((id) => this.has(id, c));
    if (had.length) c.already = had;
    else delete c.already;
    // (What is over of it was told before, and stands where it stood then: the user may have changed that mail since.)
    this.mail.told(c.id, c.ids, [...c.later, ...c.proven]);
    if (this.lone(c)) this.mail.shaken();
    this.lastTold = c.id;
  }

  /** Gmail showed it did it. */
  acked(c: Command): void {
    // (And a look has shown since that it is not so any more: the Undo they pressed was for this one.)
    if (c.perhaps?.off) c.perhaps = { ...c.perhaps, others: [], open: false };
    if (c.perhaps?.off) return this.retry(c);
    if (c.state !== 'sent' && c.state !== 'checking') return;
    if (!due(c).some((id) => this.spoils(c, id))) return this.through(c);
    c.proven.push(...due(c).filter((id) => !this.spoils(c, id)));
    // (That was Gmail's last word on it. What makes the mail unread again does not wait for one more.)
    this.check(c);
  }

  /** Gmail has made what it was told: the command is done, or back in the queue for what was left for later. That is no further try. */
  private through(c: Command): void {
    this.made(c, due(c));
    c.proven.push(...due(c));
    if (!c.later.length) {
      c.state = 'done';
      return;
    }
    c.state = 'queued';
    c.tries = 0;
    c.told = false;
    c.later = [];
  }

  /** Those Gmail has not shown to be changed. */
  private unmade(c: Command): ThreadId[] {
    return c.ids.filter((id) => !c.proven.includes(id));
  }

  /** Gmail said nothing, or could not be told: a fresh read has to tell. */
  check(c: Command): void {
    if (c.state === 'sent' || c.state === 'running') c.state = 'checking';
  }

  /**
   * Once more, or given up when it was tried enough or the user took it
   * back meanwhile. What Gmail has made of it stays made: the command is
   * then done for that part, z takes that part back, and only the rest is
   * said to have failed.
   *
   * What makes mail unread again that nobody has read is told once more also
   * where the user may have taken it back with an Undo of Gmail's, and nobody
   * can say (`taken`). They never asked for it. Given up, that mail stayed read
   * and nothing said so: brought back by z and archived again by that Undo it
   * was mail nobody had seen, and looked like mail they had (seed "1527,paged"
   * of lib/fakepage).
   */
  retry(c: Command): void {
    // (What that Undo may have been for is known in a moment, and that it is not known at the latest when Gmail has said nothing for so long.)
    if (c.perhaps?.open && !c.perhaps.off && c.state === 'sent') return void (c.perhaps.off = true);
    const rest = this.unmade(c);
    this.mail.drop(c.id, rest);
    this.spoiled = this.spoiled.filter(([x]) => x !== c);
    const taken = this.taken(c) ?? (c.mends ? false : null);
    if (taken) c.takenBack = true;
    if (taken === false) delete c.perhaps;
    // The mail is not as we took it that Gmail would have it. What Gmail did to it is not ours to say, and its Undo is still the way back.
    if (c.only) {
      c.ids = [...c.proven];
      c.asked = [...c.proven];
      c.last = [...c.proven];
      c.state = 'done';
      return;
    }
    // (What the user did by their own hand is not done over from here.)
    if (c.tries < (c.mends ? MEND_TRIES : MAX_TRIES) && c.undoneBy === undefined && taken === false && c.hand === undefined) {
      c.told = false;
      c.later = [];
      c.state = 'queued';
      this.mail.change(c.id, c.op, rest);
      return;
    }
    // Nothing to say of what the user took back, or never asked for, or made with Gmail itself and saw there.
    const say = c.undoneBy === undefined && !taken && !c.mends && c.hand === undefined;
    if (rest.length === c.ids.length) {
      c.state = 'failed';
      if (say) this.failures.push(c);
      return;
    }
    if (say) this.failures.push({ ...c, ids: rest, state: 'failed' });
    c.ids = c.ids.filter((id) => !rest.includes(id));
    c.missed = rest;
    c.later = [];
    c.state = 'done';
  }

  /**
   * The user changed this about these conversations with Gmail itself, just
   * now: that is the later word. A change of ours to the same thing that
   * Gmail had heard of before is over for them: no look can tell any more
   * whether Gmail made it, and told once more it would undo what the user
   * did since. (One that Gmail never heard of comes after it.) Marked as
   * read, it is not made unread again for having been opened behind our list,
   * and marked as unread it is not made read for having been read before.
   */
  overtaken(op: Op, ids: readonly ThreadId[]): void {
    if (op.type === 'read') {
      for (const id of ids) {
        if (op.on) this.reads(id);
        else this.unmend('read', id);
      }
    }
    for (const c of this.open()) {
      if (c.hand !== undefined || c.mends || !c.heard || c.state === 'running' || aspect(c.op) !== aspect(op)) continue;
      for (const id of c.ids) if (ids.includes(id)) this.settle(c, id);
    }
  }

  /**
   * The command is over for this conversation, whatever Gmail made of it.
   * (What Gmail was told stands on screen, below what came since. What it
   * was still to be told goes.) Where Gmail surely made nothing of it, as
   * of the last part of a change that goes in parts, it is no part of the
   * command any more: that would be called done of mail nothing happened to.
   */
  private settle(c: Command, id: ThreadId): void {
    if (c.proven.includes(id)) return;
    // (The user's own hand was the later word on that, too.)
    if (this.owed.get(id) === c) this.owed.delete(id);
    const waits = !c.told || c.later.includes(id);
    if (waits) this.mail.drop(c.id, [id]);
    if (!waits || this.mail.doubted(id, c.op)) return void c.proven.push(id);
    c.ids = c.ids.filter((x) => x !== id);
    c.later = c.later.filter((x) => x !== id);
    if (!c.ids.length) c.state = 'cancelled';
  }

  // ---- an Undo of Gmail's that was for one of several ----

  /**
   * The user pressed an Undo of Gmail's, and it was for one of these: the
   * engine cannot say for which (port.ts, 'perhaps'). Where Gmail turns out
   * not to have the mail of one of ours as the key asked, that can be the
   * Undo, or Gmail never made the change. Which of the two it was, the mail
   * of the others tells (`taken`).
   */
  mayBeUndone(cmds: readonly number[], open = false): void {
    const at = this.mail.tick();
    const made = cmds.filter((n) => {
      const c = this.all.get(n);
      return !!c && (c.state === 'done' || !due(c).length);
    });
    for (const n of cmds) {
      const c = this.all.get(n);
      if (!c || over(c) || c.hand !== undefined) continue;
      const was = c.perhaps?.open ? c.perhaps : undefined;
      const others = cmds.filter((x) => x !== n);
      // (One that is named only now was heard of because it showed that Gmail made it.)
      const since = was ? others.filter((x) => !was.others.includes(x)) : [];
      c.perhaps = { others, made: [...(was?.made ?? made.filter((x) => x !== n)), ...since], at, open };
      if (was?.off) this.retry(c);
    }
  }

  /**
   * Gmail does not have the mail of this command as the key asked. True: the
   * user took it back with that Undo. The others stand, so it was for none
   * of them. False: they did not, and Gmail never made it. Another one
   * that Gmail had made is off, so the Undo was for that one: this one is
   * tried again like any other. Null: there is no telling. It is not made
   * once more then, for the user may have taken it back, and they are told
   * that it is not made, for they may not have.
   * A command that goes in parts can be both: what Gmail had made of it is off,
   * so the Undo was for that part, and the one on its way is tried again.
   */
  private taken(c: Command): boolean | null {
    const p = c.perhaps;
    if (!p) return false;
    if (p.open) return null;
    if (c.proven.some((id) => this.mail.lookedAt(id, c.op) > p.at && !this.has(id, c))) return false;
    const how = p.others.map((n) => this.stands(n, p.at));
    if (how.every((s) => s === true)) return true;
    return p.others.some((n, i) => how[i] === false && p.made.includes(n)) ? false : null;
  }

  /** This change is as it was made, going by a look at its mail since `at`. Null: there was none, or it was changed once more since. */
  private stands(n: number, at: number): boolean | null {
    const c = this.all.get(n);
    if (!c?.ids.length) return null;
    if (c.ids.some((id) => this.mail.lookedAt(id, c.op) <= at || this.mail.toldSince(id, at))) return null;
    return c.ids.every((id) => isNoop(c.op, this.mail.believed(id)!));
  }

  /**
   * What a read of Gmail proves. A command Gmail has not answered is done
   * when each of its conversations was seen as it left them, and is tried
   * again as soon as one was seen otherwise. (Not one that Gmail had shown
   * to be changed before: it changed since.) But it is not given up for all
   * of them by what was seen of one: see `others`.
   */
  evidence(found: readonly Evidence[]): void {
    const wrong = new Set<number>();
    for (const e of found) {
      // The user has read it, and Gmail did not mark it by itself: it is told.
      if (!e.cmd) this.join(READ, [e.id], { mends: 'read' });
      const c = this.all.get(e.cmd);
      if (!c || over(c) || c.proven.includes(e.id)) continue;
      if (!e.ok) wrong.add(c.id), this.amiss.push([c, e.id]);
      else if (!this.spoils(c, e.id)) {
        this.made(c, [e.id]);
        c.proven.push(e.id);
      }
    }
    for (const c of this.open()) {
      if (c.state !== 'sent' && c.state !== 'checking') continue;
      if ((wrong.has(c.id) || this.isAmiss(c)) && !this.others(c)) this.retry(c);
      else if (c.told && !due(c).length) this.through(c);
    }
    this.amiss = this.amiss.filter(([c]) => c.state === 'checking');
  }

  private isAmiss(c: Command, id?: ThreadId): boolean {
    return this.amiss.some(([x, y]) => x === c && (id === undefined || y === id));
  }

  /**
   * Gmail was told of it as often as it is, one look has shown some of its
   * mail otherwise, and more of it is still to be looked at (`unproven`): it
   * is given up after that, and only for what Gmail has not made. Given up at
   * once the user read that none of seven were deleted, where three were (the
   * chips of the first one looked at said how it was before).
   */
  private others(c: Command): boolean {
    const last = c.state === 'checking' && c.told && c.tries >= MAX_TRIES && c.undoneBy === undefined && !c.perhaps && c.hand === undefined;
    return last && tells(c) && due(c).some((id) => !this.isAmiss(c, id));
  }

  /**
   * After a fresh read: the commands Gmail could not be told (they have no
   * proof to wait for) go back in the queue. One that has nothing left to
   * change is over: Gmail may well have made the change on an earlier try
   * without a word, and could not find the mail again because of it. Where
   * the read could not tell whether it did, a look at the conversation
   * itself has to (`looked`: those there was one at).
   *
   * No such look tells of a star, or of read and unread: only a row does.
   * So one of those that Gmail heard of before is not given up after a read
   * that did not show its mail (`hidden`). `inbox`: it was the inbox that was
   * read. True: it is to be read once more for that.
   */
  recheck(looked: readonly ThreadId[] = [], inbox = false): boolean {
    let more = false;
    for (const c of this.open()) {
      if (c.state !== 'checking' || c.told) continue;
      if (!this.targets(c).length) this.skip(c);
      else if (this.unknown(c).every((id) => looked.includes(id))) {
        if (this.hidden(c, inbox)) more = true;
        else this.retry(c);
      }
    }
    return more;
  }

  /**
   * It would be given up now, and nothing has shown yet what Gmail made of it.
   * Gmail was told of a star, put it on and said nothing. Told once more it
   * could not: there was nothing left to press. Then a read that was cut
   * short, or a look at another email, showed nothing of that mail, and the
   * user was told that the star could not be put on (seeds 700087 and
   * "700262,paged" of lib/sim).
   *
   * But this comes to an end. Mail that is not in the inbox is in no read of
   * it: all of it was read without that mail, or it was archived. And reads
   * that come out incomplete are waited for MAX_READS times.
   */
  private hidden(c: Command, inbox: boolean): boolean {
    const last = c.tries >= (c.mends ? MEND_TRIES : MAX_TRIES) && c.undoneBy === undefined;
    if (!last || !c.heard || tells(c)) return false;
    if (!this.unmade(c).some((id) => this.mail.doubted(id, c.op) && this.mail.believed(id)?.inbox)) return false;
    if (inbox) c.unshown = (c.unshown ?? 0) + 1;
    return (c.unshown ?? 0) < MAX_READS;
  }

  /** Those of a command in 'checking' of which a look at the conversation itself could tell whether Gmail made the change, and nothing else has. */
  private unknown(c: Command): ThreadId[] {
    if (!tells(c)) return [];
    return c.told ? due(c) : c.asked.filter((id) => !c.proven.includes(id) && this.mail.doubted(id, c.op));
  }

  /**
   * The conversations no read has shown yet as a command left them that
   * Gmail was told and did not answer. After the inbox was read, these are
   * not in it: they have to be looked at themselves. Only where that can
   * tell: opened by its id a conversation says where it is and which labels
   * it has, not whether it was read or has a star.
   */
  unproven(): ThreadId[] {
    return [...new Set(this.open().flatMap((c) => (c.state === 'checking' ? this.unknown(c) : [])))];
  }

  /**
   * The labels Gmail could not be told of, or did not answer, for just this
   * conversation. While it is the email being read its own head says what
   * came of them: the inbox is not needed for that.
   */
  labelsOwed(id: ThreadId): Command[] {
    return this.open().filter((c) => c.state === 'checking' && c.op.type === 'label' && this.unmade(c).every((x) => x === id));
  }

  /** The email being read was looked at right there, and these still have no proof: over where nothing is left to change, else once more, or given up. */
  relabel(id: ThreadId): void {
    for (const c of this.labelsOwed(id)) {
      if (!c.told && !this.targets(c).length) this.skip(c);
      else this.retry(c);
    }
  }

  /** There is one Gmail could not be told of: the inbox has to be read before it can go. */
  stuck(): boolean {
    return this.open().some((c) => c.state === 'checking' && !c.told);
  }

  /**
   * Those Gmail was told of and never answered, and those it could not be told
   * of, that can be settled while an email is up (runner.ts, "A change Gmail
   * never answered"; the second kind waited until the email was closed, which
   * was how a star taken off stayed owed for minutes), with the mail
   * nothing has shown yet, and whether a look at that mail by its id tells.
   * Where it does not (read or unread, a star) the change is told once more
   * (`retry`): by its id that begins with how the mail is there, and nothing
   * is pressed where it is made already. So not one that was told as often as
   * it is: that would be given up with nobody having looked. Nor what the user
   * did with Gmail itself, which is not told again from here; nor one that an
   * Undo of theirs may have been for.
   */
  unanswered(): { c: Command; ids: ThreadId[]; look: boolean }[] {
    const again = (c: Command): boolean => c.hand === undefined && (c.undoneBy !== undefined || c.tries < (c.mends ? MEND_TRIES : MAX_TRIES));
    return this.open()
      .filter((c) => c.state === 'checking' && !c.perhaps && !this.lone(c) && (tells(c) || again(c)))
      .map((c) => ({ c, ids: due(c), look: tells(c) }))
      .filter(({ c, ids }) => ids.length > 0 && !ids.some((id) => this.spoils(c, id)));
  }

  /**
   * These conversations were looked at themselves, and a command still has
   * no proof: once more, or given up. `whole`: all of the inbox was read
   * just now. Then the same goes for a command no look at a conversation
   * itself can tell anything of.
   */
  distrust(looked: readonly ThreadId[], whole = false): void {
    for (const c of this.open()) {
      // (It waits for its mail to be unread again.)
      if (due(c).length && due(c).every((id) => this.spoils(c, id))) continue;
      if (c.state === 'checking' && c.told && ((whole && !tells(c)) || due(c).every((id) => looked.includes(id)))) this.retry(c);
    }
  }

  // ---- mail that is opened behind our list ----

  /**
   * Gmail has this conversation up behind our list, and has it as read from
   * here on. Nobody read it: where it was unread it shows as that all along,
   * and is made unread again. `late`: it came up as Gmail had been sent on from
   * it already. That is mail the user has passed by (`passedBy`), and nobody
   * waits for it: the email they read was taken from them for 1.1 to 1.5s, 3s
   * after they had come to rest on it (a j every second, onto mail that takes as long).
   */
  peeked(id: ThreadId, late = false): void {
    const was = this.mail.believed(id);
    this.mail.byGmail(id, READ);
    if (was?.unread && late) this.passed.add(id);
    if (was?.unread) this.goesBack(id);
  }

  /**
   * Gmail had these up for the user, and has them as read by now. The user
   * went on before they had seen them. They were unread as they came up, and
   * are again: on our screen from now on, in Gmail when it costs nobody
   * anything (runner.ts).
   */
  passedBy(ids: readonly ThreadId[]): void {
    for (const id of ids) {
      this.mail.byGmail(id, READ);
      this.passed.add(id);
      this.goesBack(id);
    }
    this.mend();
  }

  /** Gmail has it as read, and nobody has read it. */
  private goesBack(id: ThreadId): void {
    this.owed.set(id, this.decides(id));
    for (const c of this.open()) if (c.op.type === 'read' && !c.op.on && !c.mends && c.told && due(c).includes(id) && !this.spoils(c, id)) this.spoiled.push([c, id]);
  }

  /**
   * The user has given `c`, about mail that still waits to be unread again as
   * nobody has seen it.
   * - Marked as read by them it is read, and Gmail has it so already. Taken
   *   back before Gmail was told, that says nothing, and it waits again.
   * - Brought back to the inbox it is unread again after that, not before: in
   *   the same step, where Gmail has it up for that by its id (Port.also).
   */
  private unseenAfter(c: Command): void {
    const waits = (x: Command): boolean => !!x.unseen && !!x.mends && x.state === 'queued' && x.ids.some((id) => c.ids.includes(id));
    if (c.op.type === 'read' && c.op.on) {
      for (const x of this.open().filter(waits)) {
        x.state = 'cancelled';
        this.mail.drop(x.id, x.ids);
        for (const id of x.ids) this.owed.set(id, c), this.passed.add(id);
      }
    } else if (c.op.type === 'inbox') this.live = [...this.open().filter((x) => !waits(x)), ...this.live.filter(waits)];
  }

  private spoils(c: Command, id: ThreadId): boolean {
    return this.spoiled.some(([x, y]) => x === c && y === id);
  }

  /** Those of them whose mail nothing is to make unread again (any more). */
  private spared(): [Command, ThreadId][] {
    if (!this.spoiled.length) return [];
    const mends = this.open().filter((c) => c.mends === 'unread');
    return this.spoiled.filter(([, id]) => !this.owed.has(id) && !mends.some((c) => c.ids.includes(id)));
  }

  /**
   * The change still to be told that says in the end whether this conversation is read. (Not one that goes in parts and has
   * made this one unread already: it came up after that, and is read by now. It was called done with the last of the others,
   * and the mail stayed read: seed 3529 of lib/fakepage. Marked as read by it, it is as the user wants it.)
   */
  private decides(id: ThreadId): Command | null {
    const c = this.open().filter((c) => c.op.type === 'read' && c.ids.includes(id) && (!c.told || c.later.includes(id))).pop();
    return c && !(c.op.type === 'read' && !c.op.on && c.proven.includes(id)) ? c : null;
  }

  /** Mail that is to be unread again, and nothing else decides about that (any more). Or it is, and a change of the user's waited for that. */
  owes(): boolean {
    return [...this.owed].some(([id, c]) => !this.awaited(id, c)) || this.spared().length > 0;
  }

  /** That change is still to say whether this conversation is read. (Not one that is about it no more: taken back, or given up, before Gmail was told of this one.) */
  private awaited(id: ThreadId, by: Command | null): boolean {
    return !!by && !over(by) && by.ids.includes(id);
  }

  /**
   * The changes that make it unread again join the queue, before whatever
   * else waits there for that conversation: its row may be at hand now, and
   * once it was archived again it would have to be opened once more. Where
   * nothing came of the user's change that was to decide, and another one
   * was pressed since, that one decides. And what waited for mail to be
   * unread again is done, or, where that could not be done, tried again like
   * any other change Gmail has not made.
   */
  mend(): void {
    for (const [id, by] of this.owed) {
      if (this.awaited(id, by)) continue;
      // (Called done of the others alone, it has said nothing of this one.)
      const said = by?.state === 'done' && by.ids.includes(id);
      const next = said ? null : this.decides(id);
      if (next) {
        this.owed.set(id, next);
        continue;
      }
      this.owed.delete(id);
      const unseen = this.passed.delete(id);
      // (That one was the later word, whatever it says. But what was taken back by it nobody has seen made: that is not called done.)
      if (said) this.disown(id);
      if (said) this.spare(id, true);
      if (said || !this.mail.has(id)) continue;
      const c = this.join(UNREAD, [id], { mends: 'unread', ...(unseen ? { unseen } : {}) });
      // (Not before it is brought back: `unseenAfter`.)
      const at = this.live.findIndex((x) => x.state === 'queued' && x.ids.includes(id) && !(unseen && x.op.type === 'inbox'));
      this.live.splice(at, 0, ...this.live.splice(this.live.indexOf(c), 1));
    }
    for (const [, id] of this.spared()) this.spare(id, !!this.mail.believed(id)?.unread);
  }

  /** The user's changes to this mail that waited for it to be unread again, and that they took back since: Gmail was never seen to have made them. */
  private disown(id: ThreadId): void {
    const back = this.spoiled.filter(([c, x]) => x === id && c.undoneBy !== undefined);
    this.evidence(back.map(([c]) => ({ cmd: c.id, id, ok: false })));
  }

  /** Nothing is to make it unread again any more: what waited for that is over (`ok`), or was not made. */
  private spare(id: ThreadId, ok: boolean): void {
    const those = this.spoiled.filter(([, x]) => x === id);
    this.spoiled = this.spoiled.filter(([, x]) => x !== id);
    this.evidence(those.map(([c]) => ({ cmd: c.id, id, ok })));
  }

  /**
   * The user reads this conversation: it is read now, and stays so,
   * whatever was to make it unread before that. What was to do so for mail
   * opened behind our list is off, whatever came of telling Gmail. And a
   * "mark as unread" of the user's that Gmail heard of before is over for
   * this conversation: no look can tell any more whether Gmail did it, and
   * told once more it would make mail unread that was read since.
   */
  reads(id: ThreadId): void {
    this.owed.delete(id);
    this.passed.delete(id);
    this.spoiled = this.spoiled.filter(([, x]) => x !== id);
    this.unmend('unread', id);
    for (const c of this.open()) {
      if (c.op.type !== 'read' || c.op.on || c.mends || !c.ids.includes(id)) continue;
      if (c.heard && c.state !== 'running') this.settle(c, id);
    }
  }

  /** What no key of theirs was to make of this conversation is off. */
  private unmend(mends: Command['mends'], id: ThreadId): void {
    for (const c of this.open()) {
      if (c.mends !== mends || !c.ids.includes(id)) continue;
      // (Gmail is being told this very moment: what comes of that comes, but it is not tried again.)
      if (c.state === 'running') c.undoneBy = c.id;
      else {
        c.state = 'cancelled';
        this.mail.drop(c.id, c.ids);
      }
    }
  }
}
