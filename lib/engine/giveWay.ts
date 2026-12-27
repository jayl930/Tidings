/**
 * How a still picture of an email (emailStill.ts) gives way to the email
 * itself, once Gmail has that up again behind it. One rule for every picture
 * there is: the one of an email the user went back to (lib/screen/reading.ts),
 * of one Gmail left for a moment (stay.ts), of the one a tab was opened on
 * (firstEmail.ts), of one that was closed and opened again (reopen.ts).
 *
 * - Nothing jumps. Gmail has an email up before all of it is there: what
 *   stands above its text came some 50ms later, and until then the text stood
 *   88px too high (live round 21). So the picture stays until the text of the
 *   email stands where the picture has it. That is asked of what is seen.
 * - Nor does a motion break off. A picture that is still rising in, or coming in
 *   from the side with the page (glide.ts), first comes to its place: the email
 *   behind it has none of that motion, and stood there in full while a sixth of the
 *   picture was still to come, 3 to 6px beside it (Escape, and Enter 0.2s later,
 *   on the stand-in, 2026-12-27).
 * - The email is as far down as the picture. The picture scrolls as an email
 *   does, and where the user scrolled it is where they are reading. While it
 *   is still scrolling it stays.
 *   After that the place is kept by emailPlace.ts: Gmail builds the email anew
 *   once more 50 to 75ms after it came up.
 * - Not for long: a text that comes to another place (a picture in the mail
 *   that is not loaded any more) is no reason to keep the user from the email.
 */
import type { Env } from './env';
import { scrollerOf, scrollsIn, shownOff } from './reader';

/** So long the text of an email gets to come to its place, ms, looked at this often. */
export const GIVE_MS = 300;
const LOOK_MS = 15;
/** This much further up or down is the same place, px. */
const NEAR = 1;
/** The text of a message, as Gmail marks it. */
const TEXT = 'div.a3s';

const topOf = (el: Element): number => el.getBoundingClientRect().top;

/** The text the user sees first in `from` stands in the same place in `to`. */
function same(from: HTMLElement, to: HTMLElement): boolean {
  if (Math.abs(to.scrollTop - from.scrollTop) > NEAR) return false;
  const { aside, down } = shownOff(from);
  if (aside || down) return false;
  const texts = [...from.querySelectorAll(TEXT)];
  const edge = topOf(from);
  const at = texts.findIndex((el) => el.getBoundingClientRect().bottom > edge);
  if (at < 0) return true;
  const its = to.querySelectorAll(TEXT)[at];
  return !!its && Math.abs(topOf(its) - topOf(texts[at]!)) <= NEAR;
}

export class GiveWay {
  /** When the email was there again. */
  private since: number | null = null;
  /** How far down the picture was at the last look. */
  private at: number | null = null;
  private wait: (() => void) | null = null;

  /** `again`: it is time for another look. */
  constructor(
    private env: Pick<Env, 'doc' | 'now' | 'after'>,
    private again: () => void,
  ) {}

  /** The email was there, and its picture is about to go. */
  get begun(): boolean {
    return this.since !== null;
  }

  /** The email is up behind `picture`. True: that can go. */
  gives(picture: HTMLElement): boolean {
    const now = this.env.now();
    this.since ??= now;
    const from = scrollsIn(picture);
    const to = scrollerOf(this.env.doc);
    const scrolls = !!from && this.at !== null && this.at !== from.scrollTop;
    this.at = from?.scrollTop ?? null;
    if (from && to && Math.abs(to.scrollTop - from.scrollTop) > NEAR) to.scrollTop = from.scrollTop;
    if ((!scrolls && from && to && same(from, to)) || now - this.since >= GIVE_MS) return true;
    this.wait ??= this.env.after(LOOK_MS, () => {
      this.wait = null;
      this.again();
    });
    return false;
  }

  /** The picture went, or the email did. */
  stop(): void {
    this.wait?.();
    this.wait = this.since = this.at = null;
  }
}
