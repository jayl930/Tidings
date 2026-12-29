/**
 * The text of the email a tab was opened on comes to its place 64 to 162ms
 * after the email: what stands above it, 88px high, is later than it (live
 * rounds 22 and 23, each time). In Gmail's own tab it goes down under the eyes
 * of whoever reads. Here nothing of the email is on show at that moment
 * (lib/screen/stage.ts), so it is waited for: the user sees the text that much
 * later, once, and where it stays. The picture taken then has it in its place
 * too, and Gmail's own text is waited for by that (giveWay.ts).
 *
 * - It has come once the text stands further down than it did at first, by
 *   more than a line or the label chips.
 * - The text itself is later than the head of the email, and until it is there
 *   nothing says where it stands. What stands above it came 64 to 107ms after
 *   the text (live round 23). So the time goes from the text on: it went from
 *   the head on before, was over too soon, and the picture and the email behind
 *   it both had the text 88px too high (live round 24, nine of ten).
 * - Not for long: TEXT_MS after the text, or after it is known that none comes
 *   (an attachment alone), and HEAD_MS after the head where nothing is known,
 *   the email is seen as it is.
 */
import type { Env } from './env';
import { hasNone } from './reader';

/** So long after the text of the email is there what stands above it is waited for, ms. */
export const TEXT_MS = 300;
/** So long after its head the text is waited for, ms. */
export const HEAD_MS = 1_000;
/** It is looked at this often, ms. */
const LOOK_MS = 15;
/** Less is not what stands above the text, px. (That is 88px. The chips are 60 to 66px, a line of them 28px.) */
const FAR = 70;

export class TextStands {
  /** When the head of the email was there, and when its text was. */
  private since: number | null = null;
  private text: number | null = null;
  /** So far below its subject the text stood at first, px. */
  private first: number | null = null;
  private wait: (() => void) | null = null;

  /** `again`: it is time for another look. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after'>,
    private again: () => void,
  ) {}

  /** The email is up. True: its text stands where it stays, as far as anybody can say. */
  stands(view: HTMLElement): boolean {
    const its = view.querySelector<HTMLElement>('div.a3s');
    const [subject, text] = [view.querySelector('h2.hP'), its].map((el) => el?.getBoundingClientRect().top);
    // (A text that is out of sight has no place: it is said to stand at the top of the window.)
    const at = subject === undefined || text === undefined || text < subject ? null : text - subject;
    const now = this.env.now();
    this.since ??= now;
    if (at !== null && this.first === null) {
      this.text = now;
      this.first = at;
    } else if (its && hasNone(its)) this.text ??= now;
    if (this.text === null ? now - this.since >= HEAD_MS : now - this.text >= TEXT_MS || (at !== null && at - this.first! >= FAR)) return true;
    this.wait ??= this.env.after(LOOK_MS, () => {
      this.wait = null;
      this.again();
    });
    return false;
  }

  /** Nothing is waited for any more. */
  stop(): void {
    this.wait?.();
    this.wait = null;
  }
}
