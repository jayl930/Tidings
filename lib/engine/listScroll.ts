/**
 * Our list scrolls after the cursor as the user goes from row to row by the
 * keys, as it does in the structure in use:
 *
 * - Where to is as in Gmail's own list (live 2026-12-21, noted in
 *   lib/keys/jumpGlide.ts): a row that is not in sight as a whole comes to
 *   the middle, or as near to it as the list goes.
 * - A way of more than a row and a half is made in a glide of 0.2s, that
 *   structure's own. A shorter one is made at once, and so is any for whoever
 *   asked the browser for less motion.
 * - A step in the middle of a glide goes by where the list is on its way to:
 *   a row that is in sight there leaves it as it is. A new way begins where
 *   the list shows at that moment.
 * - Rows that come in meanwhile take the way along: it ends at the same row.
 * - The wheel or a press of the mouse, anywhere, stops it where it is, and so
 *   does whoever else scrolls the list.
 *
 * The cursor goes elsewhere by a click, an undo or a change as well: then the
 * list goes no further than it takes, and at once (`reveal` in copy.ts).
 */
import { drawNear, placeOf, reveal, standing, type Frame } from './copy';
import type { Env } from './env';
import { maySlide } from './slides';

export const JUMP_MS = 200;
/** So many rows are gone past at once, without a glide. */
const AT_ONCE = 1.5;
const STOPS = ['wheel', 'pointerdown'] as const;

export class ListScroll {
  /** `set`: how far the list was scrolled by the last frame of it. */
  private glide: { from: number; to: number; began: number; set: number; next: () => void } | null = null;

  constructor(
    private frame: Frame,
    private env: Pick<Env, 'now' | 'frame'>,
  ) {}

  /** The cursor came to this row by a key. */
  follow(row: HTMLElement): void {
    const { scroller } = this.frame;
    const list = standing(this.frame);
    if (!list) return;
    if (this.moved()) this.stop();
    const goal = this.glide?.to ?? list.scroll;
    const at = placeOf(this.frame, row) + list.scroll;
    if (at >= goal && at + list.high <= goal + list.sight) {
      if (!this.glide) reveal(this.frame, row, true);
      return;
    }
    this.stop();
    scroller.scrollTop = Math.round(at - (list.sight - list.high) / 2);
    // (That is as far as the list goes, near either end of it.)
    const to = scroller.scrollTop;
    if (Math.abs(to - list.scroll) < list.high * AT_ONCE || !maySlide(scroller.ownerDocument)) return drawNear(this.frame);
    scroller.scrollTop = list.scroll;
    for (const type of STOPS) scroller.ownerDocument.addEventListener(type, this.stop, { capture: true, passive: true });
    this.glide = { from: list.scroll, to, began: this.env.now(), set: list.scroll, next: this.env.frame(this.step) };
  }

  /** Where the list is on its way to. Null: it stands. */
  get goal(): number | null {
    return this.glide?.to ?? null;
  }

  /** Other rows stand in the list, scrolled `was` px before: what the user looks at stands `by` px further down now, and the list goes with it. One that is on its way goes on from there. */
  shift(was: number, by: number): void {
    const { glide } = this;
    const { scroller } = this.frame;
    // (A list that got shorter may not be scrolled as far any more for that moment.)
    scroller.scrollTop = was + by;
    if (!glide) return;
    glide.from += by;
    glide.to += by;
    glide.set = scroller.scrollTop;
  }

  /** Someone else scrolled the list since the last frame: it is theirs. (The browser rounds what it is told.) */
  private moved(): boolean {
    return !!this.glide && Math.abs(this.frame.scroller.scrollTop - this.glide.set) >= 1;
  }

  private step = (): void => {
    const { glide } = this;
    if (!glide) return;
    if (this.moved()) return this.stop();
    const { scroller } = this.frame;
    const past = Math.min(1, (this.env.now() - glide.began) / JUMP_MS);
    scroller.scrollTop = glide.from + (glide.to - glide.from) * (1 - (1 - past) ** 3);
    glide.set = scroller.scrollTop;
    drawNear(this.frame);
    if (past < 1) glide.next = this.env.frame(this.step);
    else this.stop();
  };

  /** The list stays where it is. */
  stop = (): void => {
    this.glide?.next();
    this.glide = null;
    for (const type of STOPS) this.frame.scroller.ownerDocument.removeEventListener(type, this.stop, { capture: true });
  };
}
