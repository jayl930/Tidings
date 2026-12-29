/**
 * Gmail was told to go to its inbox, and nothing came of it: it is told once
 * more.
 *
 * All that is read, pressed and searched for begins at the inbox's list, and
 * Gmail is brought back to that by its address alone. In the first seconds of a
 * tab Gmail can let an address go by (unheard.ts: live round 24, C1. That it is
 * so was read from the times, not seen). Where that is the inbox's, Gmail goes on
 * showing what it had, a further page or the list of a search, under the address
 * of its inbox. The browser tells nobody of an address the tab is at already, so
 * being sent there again changed nothing: the inbox was never read to its end,
 * no change was told, and only the user's own hand got Gmail out of it. (On the
 * stand-in 11 of 300 random starts ended like that. A tab that stood still with a
 * third of the inbox was seen live in round 26; whether it was this is not
 * known.)
 *
 * So where Gmail's address has been the inbox's for a while with something else
 * on show, Gmail is sent to the second page of the inbox and on from there, once
 * it can have heard of that (GAP_MS, saidAgain.ts). That page is an address of the
 * inbox as well: our own list stays where it is meanwhile. Both are written over
 * the step the tab is on.
 *
 * The way back takes 0.03 to 0.4s, and Gmail has nothing to load for it. LOST_MS
 * is well past that. It is past STRAY_MS, too (away.ts): a list that comes up late
 * under this address has gone by then, and a new one of the inbox's, where Gmail
 * has built its lists anew, is taken for that. It is twice as long each further time, and after TIMES it is left at
 * that until something else is on show, or the address is another one: then it is
 * nothing this code knows.
 */
import type { Course } from './course';
import { pageHash, pageOf } from './dom';
import { GAP_MS } from './saidAgain';

export const LOST_MS = 2_500;
export const TIMES = 6;

export class HomeAgain {
  /** What has been on show under the inbox's address, since when, and how often Gmail was told again. */
  private at: { view: HTMLElement; since: number; times: number } | null = null;
  /** It was sent to the second page, to go on from there. */
  private between = false;
  private timer: (() => void) | null = null;

  constructor(
    private course: Course,
    private settle: () => void,
  ) {}

  /** `other`: what Gmail has on show, where that is not the list its address names. True: it is on its way there once more, and nothing else is to be asked of it at this look. */
  look(other: HTMLElement | null): boolean {
    const { course } = this;
    const { door: env, now: hash } = course;
    if (this.between) {
      // (The user, or Gmail, has gone somewhere else.)
      if (hash !== pageHash(2)) return this.drop(), false;
      if (env.now() - course.since < GAP_MS) return true;
      this.between = false;
      env.go('us', 'inbox');
      this.wait();
      return true;
    }
    if (!other || pageOf(hash) !== 1) return this.drop(), false;
    if (this.at?.view !== other) this.at = { view: other, since: env.now(), times: 0 };
    const { at } = this;
    if (at.times >= TIMES) return false;
    if (env.now() - at.since < this.ms) return this.wait(), false;
    at.times++;
    at.since = env.now();
    this.between = true;
    env.go('us', pageHash(2));
    this.wake(GAP_MS);
    return true;
  }

  stop(): void {
    this.drop();
  }

  private get ms(): number {
    return LOST_MS << this.at!.times;
  }

  private drop(): void {
    this.at = null;
    this.between = false;
    this.timer?.();
    this.timer = null;
  }

  private wait(): void {
    if (this.at && !this.timer) this.wake(this.at.since + this.ms - this.course.door.now());
  }

  private wake(ms: number): void {
    this.timer?.();
    this.timer = this.course.door.after(Math.max(0, ms), () => {
      this.timer = null;
      this.settle();
    });
  }
}
