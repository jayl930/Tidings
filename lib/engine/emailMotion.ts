/**
 * One email takes the place of another beside our list: the motion of the
 * structure in use (lib/gmail-dom/readMotion.ts), copied with its numbers.
 *
 * - The one that was up fades out as it goes a little way up, and the next
 *   one rises in from below. To the email above both run the other way.
 * - Past the last email, or the first, the one that is up gives a little and
 *   comes back.
 * - What moves is what stands in the part of Gmail's reader that scrolls, not
 *   that part itself: its scroll bar stays put. Gmail's buttons over the email
 *   go along, so that the two are one. (By `translate`: they are tied to the
 *   scrolling by `transform`, see reader.ts.)
 * - One that left the list (archived, deleted) goes the same way, but stays to
 *   be seen, pale, in the place of the next one until that is there. What is
 *   seen of it is a picture (emailStill.ts): Gmail leaves the email itself.
 * - An email that faded out stays out of sight until the next one comes, or
 *   until it is asked back. The browser runs all of it by itself, whatever the
 *   page is busy with.
 *
 * When any of this happens is told in lib/screen/reading.ts.
 */
import { turningParts } from './reader';
import { maySlide } from './slides';

/** How long each takes, how far it goes, px, and its curve. */
export const OUT = { ms: 110, by: 10, curve: 'ease-in' };
export const IN = { ms: 220, by: 18, curve: 'cubic-bezier(.2,0,0,1)' };
export const NUDGE = { ms: 260, by: 10, curve: 'ease-out' };
/** No other email came: the one that faded out is there again. */
export const BACK = { ms: 150, by: 0, curve: 'ease-out' };
/** So much is seen of an email that left the list, until the next one is there. */
export const PALE = 0.4;

/** From this long after the next one began to come in, ms, more is seen of it than of the pale one it takes the place of. */
export const SEEN_MS = 36;

/** To the email below, or to the one above. */
export type Way = 1 | -1;

/** How the email shows at one point of a motion: how much of it, and how far down from its place, px. */
interface Pose {
  seen?: number;
  down: number;
}

export class EmailMotion {
  private runs: Animation[] = [];
  /** The email faded out, or is about to. */
  private out = false;

  constructor(private doc: Document) {}

  /** The email that is up leaves, for the next one that way. One that left already stays out of sight. */
  leave(way: Way): void {
    if (this.out) return;
    this.play([{ seen: 1, down: 0 }, { seen: 0, down: -way * OUT.by }], OUT, true);
  }

  /** This picture of an email that left the list goes pale, on its way to the next one that way. (`parts`: what of it moves. Without a motion it is pale at once.) */
  pale(way: Way, parts: HTMLElement[]): void {
    for (const part of parts) part.style.opacity = String(PALE);
    if (maySlide(this.doc)) this.play([{ seen: 1, down: 0 }, { seen: PALE, down: -way * OUT.by }], OUT, true, parts);
    else this.still();
    this.out = true;
  }

  /** The next one, which is up now, comes in. `parts`: what of it moves, where it is a picture of an email (emailStill.ts). */
  come(way: Way, parts?: HTMLElement[]): void {
    this.play([{ seen: 0, down: way * IN.by }, { seen: 1, down: 0 }], IN, false, parts);
  }

  /** There is no other email that way. */
  nudge(way: Way): void {
    this.play([{ down: 0 }, { down: -way * NUDGE.by }, { down: 0 }], NUDGE);
  }

  /** The email that left is to be seen again after all. */
  back(): void {
    if (this.out) this.play([{ seen: 0, down: 0 }, { seen: 1, down: 0 }], BACK);
  }

  /** What moves there goes on, and is not this one's any more: whoever has what it moves ends it, by the call this returns. */
  letGo(): () => void {
    const { runs } = this;
    this.out = false;
    this.runs = [];
    return () => runs.forEach((run) => run.cancel());
  }

  /** The email shows as it is, in its place. */
  still(): void {
    this.out = false;
    for (const run of this.runs.splice(0)) run.cancel();
  }

  private play(poses: readonly Pose[], how: { ms: number; curve: string }, stays = false, parts = turningParts(this.doc)): void {
    this.still();
    this.out = stays;
    const frames = poses.map(({ seen, down }): Keyframe => ({ ...(seen === undefined ? {} : { opacity: seen }), translate: `0 ${down}px` }));
    const runs = parts.map((part) => part.animate(frames, { duration: how.ms, easing: how.curve, fill: stays ? 'forwards' : 'none' }));
    this.runs = runs;
    // (Settled also when it is called off before its end.)
    void Promise.allSettled(runs.map((run) => run.finished)).then(() => {
      if (!stays && this.runs === runs) this.runs = [];
    });
  }
}
