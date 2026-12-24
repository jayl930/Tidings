/**
 * The queue of what Gmail still has to be told, and what became of each
 * command. A command names its conversations by id from the start: nothing
 * here depends on where Gmail's cursor is or on what is ticked.
 *
 * Gmail is told one command at a time, oldest first. Commands for the same
 * conversation go strictly one after the other: the next one waits until
 * the one before is over, so that each has its own proof and Gmail never
 * gets two changes to one conversation mixed up.
 */
import type { Mail } from './mail';
import { inverse, isNoop } from './ops';
import type { Command, Evidence, Op, ThreadId } from './types';

/** How many times Gmail is told before a command is given up. */
export const MAX_TRIES = 2;

const over = (c: Command) => c.state === 'done' || c.state === 'failed' || c.state === 'cancelled';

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
   * and Gmail is told all the same.
   */
  add(op: Op, ids: readonly ThreadId[], undoes?: number): Command | null {
    const targets = ids.filter((id) => {
      const f = this.mail.shown(id);
      return !!f && (!isNoop(op, f) || (undoes !== undefined && this.mail.doubted(id, op)));
    });
    if (!targets.length) return null;
    const c: Command = { id: ++this.seq, op, ids: targets, state: 'queued', given: this.mail.now(), tries: 0, told: false, heard: false, asked: [], proven: [] };
    if (undoes !== undefined) c.undoes = undoes;
    this.all.set(c.id, c);
    this.live.push(c);
    this.mail.change(c.id, op, targets);
    if (undoes === undefined) this.undoable.push(c.id);
    return c;
  }

  /**
   * z: the user's last change is taken back. One still waiting in the queue
   * is dropped, and that is all when Gmail never heard of it. Otherwise the
   * opposite change joins the queue, so it reaches Gmail after the one it
   * takes back. Returns the command that was dropped or added, null when
   * there is nothing to take back.
   */
  undo(): Command | null {
    for (;;) {
      const id = this.undoable.pop();
      if (id === undefined) return null;
      const c = this.all.get(id)!;
      // One that could not be done left nothing to take back: z goes to the change before it.
      if (c.state === 'cancelled' || c.state === 'failed') continue;
      if (c.state === 'queued') {
        c.state = 'cancelled';
        this.mail.drop(c.id);
        if (!c.heard) return c;
        // It waited for another try: Gmail may have done part of it the first time.
      }
      const back = this.add(inverse(c.op), c.ids, c.id);
      if (back) c.undoneBy = back.id;
      return back ?? (c.state === 'cancelled' ? c : null);
    }
  }

  // ---- telling Gmail ----

  /**
   * The command to tell Gmail next, with the conversations to tell it
   * about (none: it is done without Gmail). `can` says whether Gmail can be
   * told about those right now; a command that cannot go keeps the later
   * ones for its conversations waiting, the others pass it.
   */
  next(can: (c: Command, ids: ThreadId[]) => boolean): [Command, ThreadId[]] | undefined {
    const held = new Set<ThreadId>();
    for (const c of this.open()) {
      if (c.state === 'queued' && !c.ids.some((id) => held.has(id))) {
        const ids = this.targets(c);
        if (!ids.length || can(c, ids)) return [c, ids];
      }
      for (const id of c.ids) held.add(id);
    }
    return undefined;
  }

  /**
   * The conversations the change would still change, as Gmail has them now.
   * Where that is not known, Gmail is told all the same: it was to change
   * the same thing by itself, or no look has shown the conversation since
   * the key was pressed. The key would have changed something then, so a
   * change before it is off that should have made the difference: Gmail
   * refused that one, and may well have because the mail is not as it was
   * last seen. (Marked read somewhere else, it has no "Mark as read" to
   * press.) Nothing waits for such a look: Gmail's answer to this change
   * settles it, or the change is given up like any other.
   */
  targets(c: Command): ThreadId[] {
    if (this.vain(c)) return [];
    return c.ids.filter((id) => {
      const f = this.mail.believed(id, c.id);
      return !!f && (!isNoop(c.op, f) || this.mail.unsure(id, c.op) || !this.mail.vouched(id, c.op, c.given));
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

  /** Gmail is being told now, about `ids` (from next). */
  start(c: Command, ids: readonly ThreadId[]): void {
    c.state = 'running';
    c.tries++;
    c.asked = [...ids];
  }

  /** Telling Gmail did not begin after all: back in the queue as it was. */
  unstart(c: Command): void {
    if (c.state !== 'running') return;
    c.state = 'queued';
    c.tries--;
    c.asked = [];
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
    this.mail.drop(c.id);
  }

  /** Gmail was told, exactly for the conversations it was started with. */
  told(c: Command): void {
    if (c.state !== 'running') return;
    c.state = 'sent';
    c.told = c.heard = true;
    this.mail.told(c.id);
    this.lastTold = c.id;
  }

  /** Gmail showed it did it. */
  acked(c: Command): void {
    if (c.state === 'sent' || c.state === 'checking') c.state = 'done';
  }

  /** Gmail said nothing, or could not be told: a fresh read has to tell. */
  check(c: Command): void {
    if (c.state === 'sent' || c.state === 'running') c.state = 'checking';
  }

  /** Once more, or given up when it was tried enough or the user took it back meanwhile. */
  retry(c: Command): void {
    this.mail.drop(c.id);
    if (c.tries >= MAX_TRIES || c.undoneBy !== undefined) {
      c.state = 'failed';
      if (c.undoneBy === undefined) this.failures.push(c);
      return;
    }
    c.proven = [];
    c.told = false;
    c.state = 'queued';
    this.mail.change(c.id, c.op, c.ids);
  }

  /**
   * What a read of Gmail proves. A command Gmail has not answered is done
   * when each of its conversations was seen as it left them, and is tried
   * again as soon as one was seen otherwise.
   */
  evidence(found: readonly Evidence[]): void {
    const wrong = new Set<number>();
    for (const e of found) {
      const c = this.all.get(e.cmd);
      if (!c || over(c)) continue;
      if (!e.ok) wrong.add(c.id);
      else if (!c.proven.includes(e.id)) c.proven.push(e.id);
    }
    for (const c of this.open()) {
      if (c.state !== 'sent' && c.state !== 'checking') continue;
      if (wrong.has(c.id)) this.retry(c);
      else if (c.told && c.ids.every((id) => c.proven.includes(id))) c.state = 'done';
    }
  }

  /**
   * After a fresh read: the commands Gmail could not be told (they have no
   * proof to wait for) go back in the queue. One that has nothing left to
   * change is over: Gmail may well have made the change on an earlier try
   * without a word, and could not find the mail again because of it.
   */
  recheck(): void {
    for (const c of this.open()) {
      if (c.state !== 'checking' || c.told) continue;
      if (this.targets(c).length) this.retry(c);
      else this.skip(c);
    }
  }

  /**
   * The conversations no read has shown yet as a command Gmail did not
   * answer left them. After the inbox was read, these are not in it: they
   * have to be looked at themselves.
   */
  unproven(): ThreadId[] {
    const ids = new Set<ThreadId>();
    for (const c of this.open()) if (c.state === 'checking' && c.told) for (const id of c.ids) if (!c.proven.includes(id)) ids.add(id);
    return [...ids];
  }

  /** These conversations were looked at themselves, and a command still has no proof: once more, or given up. */
  distrust(looked: readonly ThreadId[]): void {
    for (const c of this.open()) {
      if (c.state === 'checking' && c.told && c.ids.every((id) => c.proven.includes(id) || looked.includes(id))) this.retry(c);
    }
  }
}
