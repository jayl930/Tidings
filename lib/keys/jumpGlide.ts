import { listScroller, snapshotUp } from '../gmail-dom/snapshot';
import { dbg } from '../debug';

/*
 * ↓ (or j) past the last row in sight: Gmail scrolls its list so the cursor
 * row comes to the middle, 330-400px in one frame (live 2026-12-21, Q139,
 * list and right split alike). Reading a bundle with ↓ jumped every few rows.
 * Jay picked: the same place, reached in a glide (0.2s).
 *
 * A scroll of more than a row and a half that comes right after one of these
 * keys is Gmail's: the list is put back where it was before it paints (scroll
 * events run before the frame) and eased to where Gmail wanted it. A wheel,
 * a click or a scroll we did not cause stops the glide where it is.
 */
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'j', 'k']);
const AFTER_KEY_MS = 300;
const GLIDE_MS = 200;

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function installJumpGlide(): () => void {
  let keyAt = -1e9;
  let keyTop = 0;
  let keyEl: HTMLElement | null = null;
  let glide: { el: HTMLElement; from: number; to: number; start: number; set: number; raf: number } | null = null;

  const stop = () => {
    if (!glide) return;
    cancelAnimationFrame(glide.raf);
    glide = null;
  };
  const frame = () => {
    if (!glide) return;
    const g = glide;
    const t = Math.min(1, (performance.now() - g.start) / GLIDE_MS);
    const y = g.from + (g.to - g.from) * (1 - Math.pow(1 - t, 3));
    g.el.scrollTop = y;
    g.set = g.el.scrollTop; // the browser rounds and keeps it in range
    if (t < 1) g.raf = requestAnimationFrame(frame);
    else glide = null;
  };

  const onKey = (e: KeyboardEvent) => {
    // A person's key only: ours (sent to Gmail to move its cursor after an
    // undo, a refresh...) come with our own scrolling, which must land at once.
    if (!e.isTrusted || !KEYS.has(e.key) || e.altKey || e.metaKey || e.ctrlKey) return;
    const sc = listScroller();
    if (!sc) return;
    keyAt = performance.now();
    keyEl = sc;
    // Where the eye is: mid-glide that is the glide's place, not its goal.
    keyTop = glide && glide.el === sc ? glide.set : sc.scrollTop;
  };

  const onScroll = (e: Event) => {
    const sc = e.target;
    if (!(sc instanceof HTMLElement)) return;
    if (glide && glide.el === sc && Math.abs(sc.scrollTop - glide.set) < 1) return; // ours
    if (sc !== keyEl || performance.now() - keyAt > AFTER_KEY_MS || reduced() || snapshotUp()) {
      if (glide && glide.el === sc) stop(); // someone else moved it: leave it there
      return;
    }
    const to = sc.scrollTop;
    const from = glide && glide.el === sc ? glide.set : keyTop;
    const row = sc.querySelector<HTMLElement>('tr.zA.btb') ?? sc.querySelector<HTMLElement>('tr.zA');
    const rowH = row?.getBoundingClientRect().height || 40;
    if (Math.abs(to - from) < rowH * 1.5) {
      keyTop = to;
      return;
    }
    keyAt = -1e9; // one glide a key
    stop();
    sc.scrollTop = from;
    glide = { el: sc, from, to, start: performance.now(), set: sc.scrollTop, raf: requestAnimationFrame(frame) };
    dbg('list: Gmail jumped', Math.round(to - from), 'px for the cursor, glides there');
  };

  const onStop = () => stop();
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('wheel', onStop, { capture: true, passive: true });
  window.addEventListener('pointerdown', onStop, true);
  return () => {
    stop();
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('wheel', onStop, true);
    window.removeEventListener('pointerdown', onStop, true);
  };
}
