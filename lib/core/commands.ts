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
   * on screen from now on. Null when it would change nothing.
   */
  add(op: Op, ids: readonly ThreadId[], undoes?: number): Command | null {
    const targets = ids.filter((id) => {
      const f = this.mail.shown(id);
      return !!f && !isNoop(op, f);
    });
    if (!targets.length) return null;
    const c: Command = { id: ++this.seq, op, ids: targets, state: 'queued', tries: 0, told: false, heard: false, asked: [], proven: [] };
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
        if (c.tries === 0) return c;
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
   * Where that is not known (Gmail was to change the same thing by itself),
   * Gmail is told all the same.
   */
  targets(c: Command): ThreadId[] {
    return c.ids.filter((id) => {
      const f = this.mail.believed(id, c.id);
      return !!f && (!isNoop(c.op, f) || this.mail.unsure(id, c.op));
    });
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

  /** Nothing for Gmail to do. */
  skip(c: Command): void {
    c.state = 'done';
    this.mail.drop(c.id);
  }

  /** Gmail was told, exactly for the conversations it was started with. */
  told(c: Command): void {
    if (c.state !== 'running') return;
    c.state = 'sent';
    c.told = true;
    this.mail.told(c.id);
    this.lastTold = c.id;
  }

  /** Gmail showed it did it. `undo`: with its notice, the one that carries Gmail's own Undo. */
  acked(c: Command, undo: boolean): void {
    // The notice comes after the row has left Gmail's list, and a look at the list may have proven the change by
    // then: Gmail's own Undo is for it all the same.
    if (c.state === 'done' && c.told && undo) c.heard = true;
    if (c.state !== 'sent' && c.state !== 'checking') return;
    c.heard = undo;
    c.state = 'done';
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
    c.heard = false;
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

  /** After a fresh read: the commands Gmail could not be told (they have no proof to wait for) go back in the queue. */
  recheck(): void {
    for (const c of this.open()) if (c.state === 'checking' && !c.told) this.retry(c);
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
