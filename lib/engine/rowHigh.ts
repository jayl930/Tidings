/**
 * Gmail's rows come to another height while the tab is open: the user picks
 * another density in Gmail's quick settings (Default, Comfortable, Compact),
 * or another zoom, at which a height is rounded otherwise. Our rows are
 * copies of Gmail's, so its style sheet draws them at the new height as well.
 * But only the ones that are drawn: the others are told the height that was
 * read before (copy.ts, sizeRows), and the cards of Home and every place we
 * count went by that. The list was made of rows of two heights then, until an
 * email was opened or the tab was loaded anew (tried in Chromium, 2026-12-27).
 *
 * So the rows are looked at whenever the body they stand in comes to another
 * size, which is told before the browser paints it. Which heights Gmail has
 * is nowhere in our code: one is read, whatever it is.
 *
 * What a row says counts only where all rows that are drawn say the same:
 * one that is another by itself (a file's chips, a longer word) is no density.
 */
import { drawnHigh, highOf, type Frame } from './copy';
import type { Env } from './env';

/** Rows this much higher or lower are as high as they were, px. (A hundred of them are off by a pixel then.) */
const SAME = 0.01;

/** `other` is told how high our rows were, once they are drawn at another height than that. Returns the call that stops it. */
export function watchHigh(frame: Frame, env: Pick<Env, 'sizes'>, other: (was: number) => void): () => void {
  return env.sizes([frame.body], () => {
    const was = highOf(frame);
    const now = was === null ? null : drawnHigh(frame);
    if (was !== null && now !== null && Math.abs(now - was) > SAME) other(was);
  });
}
