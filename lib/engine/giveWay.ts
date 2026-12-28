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
 * - "Where the picture has it" is asked of the line the user reads, and of the
 *   last one in sight (line.ts). Where the message begins was not enough: the
 *   pictures in it get their height later, one by one, and the text the user read
 *   stood 304px, then 262px too high for 0.4 to 0.5s after the picture was
 *   gone (live round 26).
 * - Not for long: a text that comes to another place is no reason to keep the
 *   user from the email. GIVE_MS where the whole message has moved (a line more
 *   of label chips); LATE_MS where it is the line within its message, for that
 *   comes to its place as a rule: only a picture that is not loaded any more
 *   never does. The email is put then so that the line stands where the picture has
 *   it, and stays there as the rest comes (emailPlace.ts). Not in the middle
 *   of a scroll of the user's, which would be broken off.
 * - And two seconds are the end of it, from the moment the picture came: whatever
 *   had the email away took some of them (a trip, stay.ts, up to 1.5s of it), and the
 *   pictures in the mail came 1.3s after that. Nobody can answer, or label by what
 *   is in it, as long as a picture stands there. The email gets GIVE_MS all the
 *   same once it is back, for what stands above its text.
 */
import type { Env } from './env';
import { boxOf, foundOf, known, linesAt } from './line';
import { scrollerOf, scrollsIn, shownOff } from './reader';

/** So long the text of an email gets to come to its place, ms, looked at this often. */
export const GIVE_MS = 300;
/** So long the line the user reads gets, where the message it is in stands in its place already, ms from the moment the picture came: two seconds, with the last look, the layout and a frame in them. */
export const LATE_MS = 1_900;
/** So much longer the picture stays for a scroll of the user's that is still on its way, ms. */
const SCROLL_MS = 600;
const LOOK_MS = 15;
/** This much further up or down is the same place, px. */
const NEAR = 1;
/** The text of a message, as Gmail marks it. */
const TEXT = 'div.a3s';

const topOf = (el: Element): number => el.getBoundingClientRect().top;

/** So much further down in `to` than in `from` stands the text that is there at `edge`, and the line of it that is. `late`: a picture there is still to come. Null: there is no text there. */
function offAt(from: HTMLElement, to: HTMLElement, edge: number, end: number): { text: number; line: number; late: boolean } | null {
  const texts = [...from.querySelectorAll(TEXT)];
  const at = texts.findIndex((el) => el.getBoundingClientRect().bottom > edge);
  if (at < 0) return null;
  const its = to.querySelectorAll(TEXT)[at];
  if (!its) return { text: Infinity, line: Infinity, late: false };
  const text = topOf(its) - topOf(texts[at]!);
  const { line, at: same, late } = foundOf(its, linesAt(texts[at]!, edge, end).map((n) => ({ ...known(texts[at]!, n), top: boxOf(n)!.top })));
  return { text, line: same ? boxOf(same)!.top - line!.top : text, late };
}

/** Nothing the user sees in `from` would move if `to` was there. */
function same(from: HTMLElement, to: HTMLElement, offs: ReturnType<typeof offAt>[]): boolean {
  if (Math.abs(to.scrollTop - from.scrollTop) > NEAR) return false;
  const { aside, down } = shownOff(from);
  if (aside || down) return false;
  return offs.every((off) => !off || (!off.late && Math.abs(off.text) <= NEAR && Math.abs(off.line) <= NEAR));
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

  /** The email is up behind `picture`, which stands there since `came`. True: that can go. */
  gives(picture: HTMLElement, came: number): boolean {
    const now = this.env.now();
    this.since ??= now;
    const from = scrollsIn(picture);
    const to = scrollerOf(this.env.doc);
    const scrolls = !!from && this.at !== null && this.at !== from.scrollTop;
    this.at = from?.scrollTop ?? null;
    if (from && to && Math.abs(to.scrollTop - from.scrollTop) > NEAR) to.scrollTop = from.scrollTop;
    if (from && to) {
      const edge = topOf(from);
      const end = edge + from.clientHeight;
      const offs = [offAt(from, to, edge, end), offAt(from, to, end - NEAR, end)];
      if (!scrolls && same(from, to, offs)) return true;
      const late = offs.some((off) => off && (off.late || Math.abs(off.line - off.text) > NEAR));
      const most = late ? Math.max(GIVE_MS, came + LATE_MS - this.since) : GIVE_MS;
      if (now - this.since >= most + (scrolls ? SCROLL_MS : 0)) return this.puts(from, to, offs[0]!), true;
    } else if (now - this.since >= GIVE_MS) return true;
    this.wait ??= this.env.after(LOOK_MS, () => {
      this.wait = null;
      this.again();
    });
    return false;
  }

  /** The email is seen as it is from now on: with the line the user reads where they read it. (At its top it is at its top.) */
  private puts(from: HTMLElement, to: HTMLElement, off: ReturnType<typeof offAt>): void {
    if (from.scrollTop > 0 && off && Number.isFinite(off.line) && Math.abs(off.line) > NEAR) to.scrollTop += off.line;
  }

  /** The picture went, or the email did. */
  stop(): void {
    this.wait?.();
    this.wait = this.since = this.at = null;
  }
}
