/**
 * One email takes the place of another beside our list, in a motion.
 *
 * - The one that was up goes a little way up and out, and at the same time the
 *   next one rises in from below. To the email above both run the other way.
 * - Past the last email, or the first, the one that is up gives a little and
 *   comes back.
 * - What moves is what stands in the part of Gmail's reader that scrolls, not
 *   that part itself: its scroll bar stays put. Gmail's buttons over the email
 *   go along, so that the two are one. (By `translate`: they are tied to the
 *   scrolling by `transform`, see reader.ts.)
 * - Until the next one can be read the one that was up stays, in full. Where that
 *   takes long it goes pale in its place, once: the user is on another one
 *   by then. What is seen of it is a picture (emailStill.ts): Gmail leaves the
 *   email itself, or has one there that the user only passed by.
 * - Both halves are one motion. (They were two: the one went pale at the key and
 *   stood still, and the next one rose in when Gmail had it. That was a stop and
 *   go at every step, and "in jerks" to who used it, 2026-12-29.)
 * - The browser runs all of it by itself, whatever the page is busy with.
 *
 * When any of this happens is told in lib/screen/reading.ts.
 */
import { turningParts } from './reader';
import { maySlide } from './slides';

/** How long each takes, how far it goes, px, and its curve. */
export const OUT = { ms: 110, by: 10, curve: 'ease-in' };
export const IN = { ms: 220, by: 18, curve: 'cubic-bezier(.2,0,0,1)' };
export const NUDGE = { ms: 260, by: 10, curve: 'ease-out' };
/** The one that was up goes pale in its place, for the next one takes long, or is there in full again: the user is back at it, or was sooner than the motion it came in with. */
export const DIM = { ms: 150, curve: 'ease-out' };
/** So much is seen of it then. */
export const PALE = 0.4;

/** To the email below, or to the one above. */
export type Way = 1 | -1;

/** How the email shows at one point of a motion: how much of it, and how far down from its place, px. */
export interface Pose {
  seen?: number;
  down: number;
}

export class EmailMotion {
  private runs: Animation[] = [];

  constructor(private doc: Document) {}

  /** How the email in these parts shows at this moment, and what stands there for that. Null: there is none. */
  now(parts: HTMLElement[] = turningParts(this.doc)): Required<Pose> | null {
    const view = this.doc.defaultView;
    if (!parts[0] || !view) return null;
    const { opacity, translate } = view.getComputedStyle(parts[0]);
    return { seen: opacity === '' ? 1 : Number(opacity), down: parseFloat((translate ?? '').split(' ')[1]!) || 0 };
  }

  /** The email in this picture goes pale where it is. (Who wants no motion has it pale at once.) */
  dim(parts: HTMLElement[]): void {
    const from = this.now(parts) ?? { seen: 1, down: 0 };
    this.still();
    for (const part of parts) part.style.opacity = String(PALE);
    if (maySlide(this.doc)) this.play([from, { seen: PALE, down: 0 }], DIM, parts);
  }

  /** It comes to its place and is there in full, from how it showed (`from`). */
  full(parts: HTMLElement[], from: Pose | null): void {
    this.still();
    for (const part of parts) part.style.opacity = '';
    if (from && maySlide(this.doc)) this.play([from, { seen: 1, down: 0 }], DIM, parts);
  }

  /** The one in the picture `old` goes, from how it shows (`from`), and the next one comes in as it does. (`next`: where that is a picture as well.) Returns when the old one is out of sight, and what ends its motion. */
  swap(way: Way, old: HTMLElement[], from: Required<Pose> | null, next: HTMLElement[] = turningParts(this.doc)): { gone: Promise<unknown>; over: () => void } {
    this.still();
    const { seen, down } = from ?? { seen: 1, down: 0 };
    const runs = this.run([{ seen, down }, { seen: 0, down: down - way * OUT.by }], OUT, old, 'forwards');
    this.play([{ seen: 0, down: way * IN.by }, { seen: 1, down: 0 }], IN, next);
    return { gone: Promise.allSettled(runs.map((run) => run.finished)), over: () => runs.forEach((run) => run.cancel()) };
  }

  /** There is no other email that way. */
  nudge(way: Way): void {
    this.play([{ down: 0 }, { down: -way * NUDGE.by }, { down: 0 }], NUDGE);
  }

  /** The email shows as it is, in its place. */
  still(): void {
    for (const run of this.runs.splice(0)) run.cancel();
  }

  private run(poses: readonly Pose[], how: { ms: number; curve: string }, parts: HTMLElement[], fill: FillMode = 'none'): Animation[] {
    const frames = poses.map(({ seen, down }): Keyframe => ({ ...(seen === undefined ? {} : { opacity: seen }), translate: `0 ${down}px` }));
    return parts.map((part) => part.animate(frames, { duration: how.ms, easing: how.curve, fill }));
  }

  private play(poses: readonly Pose[], how: { ms: number; curve: string }, parts = turningParts(this.doc)): void {
    this.still();
    const runs = (this.runs = this.run(poses, how, parts));
    // (Settled also when it is called off before its end.)
    void Promise.allSettled(runs.map((run) => run.finished)).then(() => {
      if (this.runs === runs) this.runs = [];
    });
  }
}
