/**
 * A star is pressed until there is no star of any kind, by Gmail's own key for
 * it, s, or by a click on it: in the row of a list and in Gmail's reader alike
 * (star.ts).
 *
 * What it goes by, looked up on real Gmail with several kinds of star in use
 * (2026-12-26). The key and the click do the same:
 * - A press sooner than some 2s after the last one on that very star, whoever
 *   made it, brings the next kind, and after the last kind none.
 * - Any later one (2128ms and more) takes a star of whatever kind off at once.
 * - The star shows it 24 to 90ms after the press, by its class. What it is
 *   called (its label) follows only after 2.1s, and is never gone by.
 *
 * So most stars go with one press. When a star was pressed last is not known
 * here, though: the user may have done it in another tab. So nothing is taken
 * to be known. After every press the star is looked at, and what is seen
 * decides:
 * - It is another kind now: the next press, at once.
 * - It has not changed yet: no press. One too many on a mail that has lost its
 *   star by then would put a new one on.
 * - It is a kind it was before: all the way round, and none was not among
 *   them. (That was never seen.) Then the star is left alone for as long as it
 *   takes for one press to be enough (REST_MS). Nothing else waits for that:
 *   the change goes back to the core ('refused' with `rests`), which asks again
 *   once it is told to ('rested').
 */
import type { ThreadId } from '../../core/types';
import { isOn } from '../dom';

/** There are no more kinds of star than this in Gmail: after so many presses without coming to none the change is given up. */
export const KINDS = 12;
/** How long a star is left alone that came all the way round: one press later than that takes any star off. Twice as long the next time. */
export const REST_MS = 2_200;
/** So often it is, for one change. */
export const RESTS = 3;

/** How a star looks: its marks, and those of what is in it. */
export const faceOf = (star: Element): string => [star, star.firstElementChild].map((el) => (el ? `${el.className} ${el.getAttribute('style') ?? ''}` : '')).join('|');

/** The presses on one star. */
export class Turns {
  /** How the star looked at each press, first to last. */
  private faces: string[] = [];

  /** It was pressed, looking like this. */
  pressed(face: string): void {
    this.faces.push(face);
  }

  /** The star is on, and looks like this. 'same': as at the last press. 'next': another kind, or it was not pressed yet: the next press is due. 'round': it was that kind before. 'enough': there are no more kinds than that. */
  came(face: string): 'same' | 'next' | 'round' | 'enough' {
    if (face === this.faces.at(-1)) return 'same';
    if (this.faces.includes(face)) return 'round';
    return this.faces.length >= KINDS ? 'enough' : 'next';
  }
}

/** The stars in the heads of an email are clicked until each is off (what a click makes of one shows there at once), or shows no change yet. */
export function clickOff(stars: ReadonlyMap<HTMLElement, Turns>, once: (star: HTMLElement) => void): void {
  for (const [star, turns] of stars) {
    while (isOn(star) && turns.came(faceOf(star)) === 'next') {
      turns.pressed(faceOf(star));
      once(star);
    }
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
