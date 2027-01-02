/**
 * Whether a button of Gmail's toolbar can be pressed at this moment. After the
 * ticks of its list have changed Gmail sees to its toolbar, and while it is at
 * that a button says so itself: aria-disabled="true". A press meanwhile is lost,
 * and nothing tells that it was.
 *
 * What it goes by, looked up on real Gmail (round 23, with two rows ticked):
 * the button of Snooze said "true" when we pressed it 65ms after the ticks, and
 * "false" 116 to 151ms after the key, some 85 to 110 after the ticks. Its menu
 * came with our second press, 0.6s later: 712 to 742ms after the key in 10 of
 * 10. The first time after a load it was done sooner, and that press was taken.
 * So how long it takes is not ours to know, and no time is waited for here:
 *
 * - A button that says "true" is not pressed. It is followed, and whoever wants
 *   to press it gets to look in the very step in which it says otherwise.
 * - One that was seen to say so since the ticks, and does not any more, can be
 *   pressed at once, however short that was.
 * - One that says nothing of the kind is pressed as if there were no such word:
 *   after the time it was given before (`quiet`), and after none where none was.
 * - Times are the way out alone: one that goes on saying "true" is pressed all
 *   the same after OFF_MS. Gmail does nothing with such a press if it means it,
 *   and if it does not, the user has what they asked for.
 *
 * Whether the other buttons over a list say so too, and with one row ticked, is
 * not looked up yet. Where they do they are waited for in the same way.
 */
import { isOff } from '../dom';
import type { Env } from '../env';

/** One that goes on saying that it cannot be pressed is pressed all the same after so long, ms. (So long after the first press the second one came, which had its menu.) */
export const OFF_MS = 600;

/** The button that is followed. */
interface Followed {
  button: HTMLElement;
  /** What is to be done with it is about the ticks as they are since then. */
  from: number;
  /** Since when it was seen to say that it cannot be pressed. Null: it never did. */
  off: number | null;
  /** When its time is up, and the end of waiting for that. */
  due: number;
  wait: () => void;
  stop: () => void;
}

export class Ready {
  private at: Followed | null = null;

  constructor(
    private env: Env,
    /** Look at Gmail now: the button says something else. */
    private look: () => void,
  ) {}

  /**
   * It can be pressed now. To be asked at every look from the ticks on until it
   * is pressed. `from`: when those were made. `quiet`: how long after that one
   * that says nothing is left alone. True: it is to be pressed in this very
   * look, and is not followed any longer.
   */
  can(button: HTMLElement, from: number, quiet = 0): boolean {
    const now = this.env.now();
    if (this.at?.button !== button || this.at.from !== from) this.follow(button, from);
    const at = this.at!;
    const can = isOff(button) ? now - (at.off ??= now) >= OFF_MS : at.off !== null || now - from >= quiet;
    if (can) this.stop();
    else this.wake(at, at.off !== null ? at.off + OFF_MS : from + quiet);
    return can;
  }

  /** It is not wanted any more. */
  stop(): void {
    this.at?.stop();
    this.at = null;
  }

  private follow(button: HTMLElement, from: number): void {
    this.stop();
    const at: Followed = { button, from, off: null, due: Infinity, wait: () => {}, stop: () => {} };
    const said = (): void => {
      if (this.at !== at) return;
      if (isOff(button)) this.wake(at, (at.off ??= this.env.now()) + OFF_MS);
      else if (at.off !== null) this.look();
    };
    // (Gmail writes both. Which of them comes first is nothing to go by: `isOff` asks for the two of them.)
    const stops = [this.env.attr(button, 'aria-disabled', said), this.env.attr(button, 'class', said)];
    at.stop = () => [...stops, at.wait].forEach((stop) => stop());
    this.at = at;
  }

  /** Whoever wants to press it looks again when its time is up, where it has said nothing until then. */
  private wake(at: Followed, due: number): void {
    const ms = due - this.env.now();
    if (due === at.due) return;
    at.wait();
    at.due = due;
    at.wait = this.env.after(Math.max(0, ms), () => {
      at.due = Infinity;
      if (this.at === at) this.look();
    });
  }
}
