/**
 * The text of the email a tab was opened on comes to its place 64 to 162ms
 * after the email: what stands above it, 88px high, is later than it (live
 * rounds 22 and 23, each time). In Gmail's own tab it goes down under the eyes
 * of whoever reads. Here nothing of the email is on show at that moment
 * (lib/screen/stage.ts), so it is waited for: the user sees the text that much
 * later, once, and where it stays. The picture taken then has it in its place
 * too, and Gmail's own text is waited for by that (giveWay.ts).
 *
 * - It has come once the text stands further down than it did at first.
 * - Not for long: LATE_MS after the email is up it is seen as it is.
 */
import { LATE_MS } from './emailPlace';
import type { Env } from './env';

/** It is looked at this often, ms. */
const LOOK_MS = 15;
/** Less is no part of an email that was late, px. (Its chips are 60px, and come much later.) */
const FAR = 20;

export class TextStands {
  private since: number | null = null;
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
    const [subject, text] = ['h2.hP', 'div.a3s'].map((x) => view.querySelector(x)?.getBoundingClientRect().top);
    const at = subject === undefined || text === undefined ? null : text - subject;
    const now = this.env.now();
    this.since ??= now;
    this.first ??= at;
    if (now - this.since >= LATE_MS || (at !== null && at - this.first! >= FAR)) return true;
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
