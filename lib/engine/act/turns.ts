/**
 * Gmail's own key for a star, s, pressed until there is no star of any
 * kind: in the row of a list and in Gmail's reader alike (star.ts).
 *
 * What it goes by, looked up on real Gmail with several kinds of star in use:
 * - s does not take the yellow star off there, it brings the next kind
 *   ("red-bang"), also 1s after the yellow one was put on. One more s, 6 to
 *   8s after that, took it off (2026-12-26). Two days before, one s had taken
 *   a yellow star off by itself. What decides is not known: how many kinds
 *   there are, or how long ago the star last changed.
 * - A star changes 0.05 to 0.3s after the press in a row, and at once in the
 *   head of an email. What it is called follows up to 2s later: so it is
 *   known by its marks alone.
 *
 * So nothing is taken to be known. After every press the star is looked at,
 * and what is seen decides:
 * - It is another kind now: the key once more, at once.
 * - It has not changed yet: no key. One too many on a mail that has lost its
 *   star by then would put a new one on.
 * - It is a kind it was before: all the way round, and none was not among
 *   them. Then Gmail goes by the time, and the star is left alone for a while
 *   (REST_MS) before the next key. Nothing else waits for that: the change goes
 *   back to the core ('refused' with `rests`), which asks again once it is told
 *   to ('rested').
 */
import type { ThreadId } from '../../core/types';
import type { Act, Tools } from './way';

/** There are no more kinds of star than this in Gmail: after so many presses without coming to none the change is given up. */
export const KINDS = 12;
/** How long a star is left alone that came all the way round. Twice as long the next time. */
export const REST_MS = 4_000;
/** So often it is, for one change. */
export const RESTS = 3;

/** How a star looks: its marks, and those of what is in it. */
export const faceOf = (star: Element): string => [star, star.firstElementChild].map((el) => (el ? `${el.className} ${el.getAttribute('style') ?? ''}` : '')).join('|');

/** The mark of no star. */
const NONE = /\baXw\b/;

/** The presses of the key for one star. */
export class Turns {
  /** How the star looked at each press, first to last. */
  private faces: string[] = [];

  /** The key was pressed with the star looking like this. */
  pressed(face: string): void {
    this.faces.push(face);
  }

  /** The key has brought one kind of star after another: there are several in use. (That it put one on first says nothing.) */
  get several(): boolean {
    return this.faces.filter((face) => !NONE.test(face)).length > 1;
  }

  /** The star is on, and looks like this. 'same': as at the last press. 'next': another kind, and the key is next. 'round': it was that kind before. 'enough': there are no more kinds than that. */
  came(face: string): 'same' | 'next' | 'round' | 'enough' {
    if (face === this.faces.at(-1)) return 'same';
    if (this.faces.includes(face)) return 'round';
    return this.faces.length >= KINDS ? 'enough' : 'next';
  }
}

/** The stars that are left alone for a while. */
export class Rests {
  private all = new Map<ThreadId, { until: number; times: number }>();

  /** This one is, from now. False: it was often enough. */
  begin(id: ThreadId, now: number): boolean {
    const times = (this.all.get(id)?.times ?? 0) + 1;
    if (times > RESTS) return this.end(id), false;
    this.all.set(id, { until: now + REST_MS * 2 ** (times - 1), times });
    return true;
  }

  /** For how long still. */
  left(id: ThreadId, now: number): number {
    return Math.max(0, (this.all.get(id)?.until ?? 0) - now);
  }

  /** It is off, or given up. */
  end(id: ThreadId): void {
    this.all.delete(id);
  }
}

/** The change goes back to the core until the first of these stars has had its rest. Nothing is wrong with it. */
export function rest(job: Act, ids: readonly ThreadId[], { loop, rests }: Tools): void {
  const { cmd } = job;
  loop.env.after(Math.min(...ids.map((id) => rests.left(id, loop.env.now()))), () => {
    loop.say({ type: 'rested', cmd });
    loop.settle();
  });
  loop.over({ type: 'refused', cmd, held: true, rests: true });
}
