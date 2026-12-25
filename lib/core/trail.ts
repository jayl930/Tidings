/**
 * What the screen did by itself: a change emptied the bundle on screen, and
 * the screen went on to the next one (or stayed, where the user set it so).
 * Kept for two who have to know:
 *
 * - z. The change that emptied the bundle is taken back, and the screen
 *   goes back with it: the user is where they were before the key. That
 *   holds while they picked no other bundle and changed no other mail since.
 *   Bundles cleared one after the other are walked back the same way, one
 *   with each z: what came after each of them was taken back before it.
 * - Whoever draws our list: one bundle's rows go and the next one's come in
 *   (lib/screen/clear.ts), where a bundle the user picks just shows.
 */
import type { ViewKey } from './types';

/** The screen's own way from one bundle to another. */
export interface Passage {
  /** The bundle that was on screen, and the one that is now: the same one where the screen stays on what was emptied. */
  from: ViewKey;
  to: ViewKey;
  /** All of a bundle went in one go, or came back so. Otherwise it was the last of its rows, by whatever took it out. */
  whole: boolean;
  /** z: the way back. */
  back: boolean;
}

/** One way the screen went, and the change that made it go. */
interface Step {
  cmd: number;
  from: ViewKey;
  to: ViewKey;
  whole: boolean;
}

export class Trail {
  /** The last time the screen went by itself: another object each time. Null: it never did. */
  last: Passage | null = null;
  /** The ways z leads back, the last one last. */
  private steps: Step[] = [];
  /** The change being made right now, which may empty the bundle on screen. */
  private doing: { cmd: number; whole: boolean } | null = null;

  /** The user changes mail: from here on a z is about that. `whole`: it is about all of the bundle on screen. */
  does(cmd: number, whole: boolean): void {
    this.doing = { cmd, whole };
  }

  /** The bundle on screen, `from`, has nothing left, and `to` is on screen now. */
  went(from: ViewKey, to: ViewKey): void {
    const by = this.doing;
    this.last = { from, to, whole: !!by?.whole, back: false };
    if (by) this.steps.push({ ...by, from, to });
    // (Nobody here emptied it: Gmail took its last mail out. The way back from there is still the user's last one.)
    else for (const s of this.steps.slice(-1)) if (s.to === from) s.to = to;
    this.doing = null;
  }

  /** The change is made, and all it did is known. One that emptied nothing is something else the user did. */
  did(): void {
    if (this.doing) this.forget();
    this.doing = null;
  }

  /** The user went somewhere else: z does not lead back any more. */
  forget(): void {
    this.steps = [];
  }

  /**
   * The change `cmd` is taken back while `at` is on screen: the way that
   * leads back from there, if it was that change that led here.
   */
  back(cmd: number, at: ViewKey): Step | null {
    const s = this.steps.pop();
    if (s?.cmd === cmd && s.to === at) return s;
    this.forget();
    return null;
  }

  /** The screen went back that way. */
  returned(s: Step): void {
    this.last = { from: s.to, to: s.from, whole: s.whole, back: true };
  }
}
