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
 * - Unfold (rail -> wide): the panel shows at its full width at once, in
 *   front, and the column starts where it was (moved left, under the panel)
 *   and glides right out from under it. The column used to pass over the
 *   panel's rows, so the list looked like it slid into the panel (Jay 2026-12-16).
 */
import { actsOverEmailNow } from './readTop';

export const GLIDE_MS = 200;
const EASE = 'cubic-bezier(.2,0,0,1)';

let running: Animation[] = [];
let backed: HTMLElement | null = null;
let raised: HTMLElement | null = null;
let held: (() => void)[] = [];

/*
 * The email starts 16px to the right of its place: a box around it that can
 * scroll got a sideways scrollbar for as long as it slid. That took 15px of
 * the list's height, and a list scrolled to its end moved by them once the
 * scrollbar went (live 2026-12-23, 1.0.426).
 */
function noSideScroll(els: HTMLElement[]) {
  const boxes = new Set<HTMLElement>();
  for (const el of els) for (let n = el.parentElement; n && n !== document.body && !boxes.has(n); n = n.parentElement) boxes.add(n);
  const open = [...boxes].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowX));
  for (const n of open) {
    const was = n.style.getPropertyValue('overflow-x');
    const prio = n.style.getPropertyPriority('overflow-x');
    n.style.setProperty('overflow-x', 'hidden', 'important');
    held.push(() => (was ? n.style.setProperty('overflow-x', was, prio) : n.style.removeProperty('overflow-x')));
  }
}

function stop() {
  for (const a of running) a.cancel();
  running = [];
  backed?.style.removeProperty('box-shadow');
  backed = null;
  raised?.style.removeProperty('z-index');
  raised = null;
  for (const back of held) back();
  held = [];
}

/** Gmail's column on its way: what stands on it, outside of it, moves along on this (snapshot's copy of the list). */
export function columnGlide(): Animation | null {
  const a = running[0];
  return a && a.playState !== 'finished' && a.playState !== 'idle' ? a : null;
}

/**
 * Where Gmail's column stands, by our slot before it: `rest` once no motion is
 * on, `shift` how far off that it is now. The slot is always in the page;
 * Gmail's main area is out of it for some frames as it swaps its view.
 */
export function columnPlace(): { rest: number; shift: number } | null {
  const slot = document.querySelector<HTMLElement>('.gmail-bundles-slot');
  const r = slot?.getBoundingClientRect();
  if (!slot || !r?.width) return null;
  const column = slot.style.position === 'fixed' ? null : (slot.nextElementSibling as HTMLElement | null);
  const moved = column && (columnGlide() || column.style.transform);
  return { rest: r.right, shift: moved ? new DOMMatrix(getComputedStyle(column).transform).m41 : 0 };
}

/**
 * `box`, a layer of ours in the page's body at its place at rest, makes the
 * column's motion `a` too. No such layer can go behind the panel: where the
 * column comes out from under it, the box is cut off at its left edge and what
 * is in it moves. Returns the stop.
 */
export function rideGlide(box: HTMLElement, a: Animation): () => void {
  const xs = (a.effect as KeyframeEffect).getKeyframes().map((k) => new DOMMatrix(k.transform as string).m41);
  const { duration, easing } = a.effect!.getTiming();
  const under = xs[0]! < 0;
  const base = parseFloat(box.style.translate) || 0;
  if (under) box.style.clipPath = 'inset(-100vh -100vw -100vh 0)';
  const mine = (under ? [...box.children] : [box]).map((el) => {
    const m = el.animate(xs.map((x) => ({ translate: `${under ? x : base + x}px 0` })), { duration, easing });
    m.startTime = a.startTime; // not begun yet: both begin with the next frame
    if (a.startTime === null) m.play();
    return m;
  });
  const stop = () => {
    for (const m of mine) m.cancel();
    box.style.clipPath = '';
  };
  void a.finished.catch(() => {}).then(stop);
  return stop;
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
  const slide = column.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], opts);
  running.push(slide);
  if (d > 0) {
    // Behind the column, the panel's colour where the panel was: copies of
    // the slot's box (its shadow), overlapping so their rounded corners
    // don't show. Never in front, so the column's edge needs no matching.
    const bg = slot.style.backgroundColor || getComputedStyle(slot).backgroundColor;
    const xs: number[] = [];
    for (let x = 48; x < d; x += 48) xs.push(x);
    xs.push(d);
    slot.style.setProperty('box-shadow', xs.map((x) => `${x}px 0 0 0 ${bg}`).join(', '));
    backed = slot;
    // Only while the column moves: a column at rest is no layer of its own, and the
    // colour stood over the list for the 60ms the email still faded in (Q281).
    slide.onfinish = () => {
      if (backed !== slot || running[0] !== slide) return;
      slot.style.removeProperty('box-shadow');
      backed = null;
    };
    if (pane) {
      const into: KeyframeAnimationOptions = { duration: GLIDE_MS, delay: 60, easing: EASE, fill: 'backwards' };
      running.push(pane.animate([{ opacity: 0, transform: 'translateX(16px)' }, { opacity: 1, transform: 'none' }], into));
      // The email's actions, which stand outside the pane, with it: alone they drifted 16px against it (live 2026-12-22, Q180).
      const acts = actsOverEmailNow();
      noSideScroll([pane, ...acts]);
      for (const a of acts) running.push(a.animate([{ opacity: 0, translate: '16px 0' }, { opacity: 1, translate: '0 0' }], into));
    }
  }
  // Unfold: the panel in front (the slot is position: relative), Gmail's list
  // card slides out from under it. No clip: a clip on the panel ran a frame
  // behind the column and a gap showed.
  if (d < 0) {
    slot.style.setProperty('z-index', '1');
    raised = slot;
  }
  const all = running;
  void Promise.allSettled(all.map((a) => a.finished)).then(() => {
    if (running === all) stop();
  });
}
