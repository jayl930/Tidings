/**
 * Right split: the panel folds to its rail when an email opens and comes
 * back when it closes. The layout changes once, in one frame (Gmail sizes
 * its panes once); what moves after that is only transforms and a clip,
 * which the compositor runs. Animating the panel's width instead made Gmail
 * re-wrap the open email on every frame, which read as lag.
 *
 * - Fold (wide -> rail): Gmail's column starts where it was (moved right by
 *   the difference) and glides left over the panel's colour. The email
 *   fades in.
 * - Unfold (rail -> wide): the column starts where it was (moved left, over
 *   the panel) and glides right, uncovering the panel.
 */
export const GLIDE_MS = 200;
const EASE = 'cubic-bezier(.2,0,0,1)';

let running: Animation[] = [];
let backed: HTMLElement | null = null;

function stop() {
  for (const a of running) a.cancel();
  running = [];
  backed?.style.removeProperty('box-shadow');
  backed = null;
}

function reduced(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Call right after the slot took its new width (same task). `from` and `to`
 * are the slot's widths, `pane` the split pane that just opened (fold) or null.
 */
export function glideSplit(slot: HTMLElement, from: number, to: number, pane: HTMLElement | null) {
  stop();
  const column = slot.nextElementSibling as HTMLElement | null;
  const d = from - to;
  if (!column || !d || reduced()) return;
  const opts: KeyframeAnimationOptions = { duration: GLIDE_MS, easing: EASE, fill: 'backwards' };
  running.push(column.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], opts));
  if (d > 0) {
    // Behind the column, the panel's colour where the panel was: copies of
    // the slot's box (its shadow), overlapping so their rounded corners
    // don't show. Never in front, so the column's edge needs no matching.
    const bg = getComputedStyle(slot).backgroundColor;
    const xs: number[] = [];
    for (let x = 48; x < d; x += 48) xs.push(x);
    xs.push(d);
    slot.style.setProperty('box-shadow', xs.map((x) => `${x}px 0 0 0 ${bg}`).join(', '));
    backed = slot;
    if (pane) running.push(pane.animate([{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], { duration: GLIDE_MS, delay: 60, easing: EASE, fill: 'backwards' }));
  }
  // Unfold: Gmail's list card (opaque, later in the page) slides off the
  // panel, which shows as it goes. No clip: a clip on the panel ran a frame
  // behind the column and a gap showed.
  const all = running;
  void Promise.allSettled(all.map((a) => a.finished)).then(() => {
    if (running === all) stop();
  });
}
