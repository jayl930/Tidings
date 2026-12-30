/**
 * Where Gmail is, where it is to be, and by whose word.
 *
 * Every address Gmail is sent to goes through the door here (`door`), with
 * whose word it is. Where it goes by any other than ours (the user's, its own
 * code, the browser's Back) is found at the next look, and strays.ts says whose
 * word that was. Nobody else writes any of it (lib/structure.test.ts).
 *
 * Whose WORD it is, is not whose STEP it is in the tab's history (`theirs`,
 * Env.mine): that one says where the browser's Back leads.
 *
 * WHICH EMAIL IS UP is not said here, for it means several things, and each
 * has its place:
 * - GmailPort.sight: the one in Gmail's reader now.
 * - Visits.last: the one the core was last told of.
 * - UpBehind.last: the one that was said to have been up behind our list, and in which view.
 * - Strays.on: one that had been given up, and has come up all the same.
 * - Draft.id: the one that what is being written belongs to.
 */
import { cleanHash } from './dom';
import type { Door, Wheel } from './env';

/** 'nobody': Gmail went there by itself, and is let stay for now. */
export type By = 'us' | 'user' | 'nobody';

export class Course {
  /** Gmail's address as it was last seen, or written. */
  at: string;
  /** Where it is to be. */
  to: string;
  by: By = 'user';
  /** When we last sent it anywhere. */
  since = -Infinity;
  /** The step of the tab's history it was last seen on at `to`. */
  private step: string | null = null;
  readonly door: Door;

  /** `sends`: the engine is about to send Gmail there. */
  constructor(
    private wheel: Wheel,
    private sends: (to: string) => void,
  ) {
    this.at = this.to = this.now;
    this.door = Object.assign(Object.create(wheel) as Wheel, {
      go: (by: 'us' | 'user', hash: string, push?: boolean, theirs?: boolean) => {
        // (Where the user has us take it is found at the next look, like any other way of theirs.)
        // (Gmail may stand on a step it added on top of ours as it left an email by itself, deleted say. Theirs is
        // written over that one, or the browser's Back led to where they have never been.)
        if (by === 'user') return wheel.go(hash, push && !(this.by !== 'user' && wheel.by() !== 'user' && wheel.atop()), theirs);
        this.sent(cleanHash(hash));
        wheel.go(hash, push, theirs);
        this.note();
      },
      rewind: () => {
        // (The address changes a moment after the call.)
        const does = wheel.rewind();
        if (does) this.sent('inbox');
        return does;
      },
    });
  }

  /** Gmail's address at this very moment. */
  get now(): string {
    return cleanHash(this.wheel.hash());
  }

  /** Gmail is where we sent it. */
  get ours(): boolean {
    return this.by === 'us' && this.now === this.to;
  }

  /** The tab begins, on whatever its address says. */
  begin(): void {
    this.to = this.now;
    this.note();
  }

  /** Gmail is at this address, and that is where it is to be from now on. */
  found(at: string, by: 'user' | 'nobody'): void {
    this.to = at;
    this.by = by;
  }

  /** Gmail is sent to where it is to be once more: back on the step it was on, where it has added one of its own. */
  again(): void {
    this.since = this.wheel.now();
    if (!this.wheel.takeBack(this.to, this.step)) this.wheel.go(this.to);
  }

  /** What its address is now has been seen. */
  note(): void {
    this.at = this.now;
    if (this.at === this.to) this.step = this.wheel.steps.at();
  }

  private sent(to: string): void {
    this.sends(to);
    this.to = to;
    this.by = 'us';
    this.since = this.wheel.now();
  }
}
