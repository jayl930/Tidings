/*
 * Rows gliding up over a row that left, or down for one that came back.
 *
 * Each row has one animation, however many rows leave or come back meanwhile,
 * and the browser runs it off the main thread: Gmail holds the page up by
 * 0.1-0.25s right after most keys, and a glide has to go on through that.
 * - Two animations that add up (`composite: 'add'`) run on the main thread:
 *   e on a bundle's copy and z stood still for as long as Gmail was busy.
 * - When the row that left goes from the layout, every row below is moved by
 *   it: the path is moved the other way in place, on the same clock. Started
 *   again from where a row seemed to be, it stepped back ~5px on screen, as
 *   the glide had gone on until the new one was drawn.
 * (Both seen on screen, QA 2026-12-22, Q274.)
 */
const EASE = 'cubic-bezier(.2,0,0,1)';

/**
 * The frame a glide set now starts in: the browser starts it at the next one
 * it draws. Counted from the key, its end cut the glide short and the rows
 * jumped the last 12px (seen on screen, QA 2026-12-22, Q272). One for all the
 * rows set off together.
 */
type Frame = { set: number; at: number; anims: Animation[] };
let frame: Frame | null = null;
function nextFrame(): Frame {
  if (frame) return frame;
  const f: Frame = { set: performance.now(), at: 0, anims: [] };
  frame = f;
  requestAnimationFrame(() => {
    f.at = performance.now();
    if (frame === f) frame = null;
  });
  return f;
}
/** When the browser started it, as far as the page knows by now (it hears of it a frame or more later). */
const began = (a: Animation | undefined) => (typeof a?.startTime === 'number' ? a.startTime : 0);
/** Runs `then` once a glide set now, `ms` long, is over; with no frame at all (a tab in the background) after half a second more. */
export function afterGlide(ms: number): (then: () => void) => void {
  const f = nextFrame();
  const left = () => (f.at ? Math.max(f.at, began(f.anims[0])) + ms + 10 : Math.max(f.set + ms, Math.min(performance.now() + 16, f.set + ms + 500))) - performance.now();
  return (then) => {
    const look = () => {
      const wait = left();
      if (wait > 0) setTimeout(look, wait);
      else then();
    };
    look();
  };
}

/** From `from` to `to`, both how far the row shows from its place in the layout. */
type Glide = { anim: Animation; from: number; to: number; frame: Frame; ms: number; delay: number };
const glides = new Map<HTMLElement, Glide>();

/** The easing's y for a time fraction x. */
function ease(x: number): number {
  const bx = (t: number) => 3 * (1 - t) * (1 - t) * t * 0.2 + t * t * t;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) {
    t = (lo + hi) / 2;
    if (bx(t) < x) lo = t;
    else hi = t;
  }
  return 3 * (1 - t) * t * t + t * t * t;
}
/*
 * Where a gliding row shows now. Not its computed style: the page's clock
 * only moves at a frame, the glide does not wait for one (live 2026-12-21,
 * Q140), and a read styles the page.
 */
function shown(g: Glide): number {
  const p = g.frame.at ? (performance.now() - (began(g.anim) || g.frame.at) - g.delay) / g.ms : 0;
  return p <= 0 ? g.from : p >= 1 ? g.to : g.from + (g.to - g.from) * ease(p);
}
const path = (from: number, to: number) => [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }];
const home = (g: Glide) => Math.abs(g.to) < 0.5;

function start(r: HTMLElement, from: number, to: number, ms: number, delay: number) {
  const old = glides.get(r);
  const g = play(r, { from, to, frame: nextFrame(), ms, delay });
  g.frame.anims.push(g.anim);
  old?.anim.cancel();
}
function play(r: HTMLElement, way: Omit<Glide, 'anim'>): Glide {
  const anim = r.animate(path(way.from, way.to), { duration: way.ms, delay: way.delay, easing: EASE, fill: 'both' });
  const g: Glide = { ...way, anim };
  glides.set(r, g);
  // Over, and where the layout has it: nothing left to hold. Otherwise it holds until the layout follows (laidOut).
  void anim.finished.then(() => glides.get(r) === g && (home(g) || !r.isConnected) && drop(r, g), () => {});
  return g;
}
function drop(r: HTMLElement, g: Glide) {
  glides.delete(r);
  g.anim.cancel();
}
function shift(g: Glide, from: number, to: number) {
  // Drawn already, but the page has not heard since when: the new path would play from its start again.
  if (g.frame.at && !began(g.anim)) g.anim.startTime = g.frame.at + 16;
  g.from += from;
  g.to += to;
  (g.anim.effect as KeyframeEffect).setKeyframes(path(g.from, g.to));
}

/*
 * Gmail draws its whole list again once it has an archive done (~0.9s after
 * the e): every row is a new element. In the middle of the next row's leaving
 * the rows below stood still with a gap above them, then jumped up (QA
 * 2026-12-23, Q289). The new row takes the old one's place, on the same clock.
 */
const standIn = new WeakMap<HTMLElement, HTMLElement>();
const now = (r: HTMLElement) => {
  for (let n = standIn.get(r); n; n = standIn.get(r)) r = n;
  return r;
};
export function redrawn(rows: Iterable<readonly [old: HTMLElement, row: HTMLElement]>) {
  for (const [old, row] of rows) {
    standIn.set(old, row);
    const g = glides.get(old);
    if (!g) continue;
    glides.delete(old);
    const on = play(row, g);
    if (g.frame.at) on.anim.startTime = began(g.anim) || g.frame.at;
    const i = g.frame.anims.indexOf(g.anim);
    if (i >= 0) g.frame.anims[i] = on.anim;
    g.anim.cancel();
  }
}

type Moves = Iterable<readonly [HTMLElement, number]>;
/** Each row goes on by its share, ahead of the layout, which follows later (laidOut). */
export function glideOn(moves: Moves, ms: number, delay = 0) {
  for (const [was, by] of moves) {
    if (Math.abs(by) < 0.5) continue;
    const r = now(was);
    const g = glides.get(r);
    // Set off in this same frame (several rows leaving at once): one glide for all.
    if (g && !g.frame.at && g.frame === frame) shift(g, 0, by);
    else start(r, g ? shown(g) : 0, (g?.to ?? 0) + by, ms, g ? 0 : delay);
  }
}
/**
 * The layout has just moved each row by this much: it goes on showing where
 * it did. `due`: how far ahead of the layout it was sent for this (glideOn),
 * when that is not the same (the list's scroll gave way by something else):
 * it ends where the layout has it all the same.
 */
export function laidOut(moves: Iterable<readonly [r: HTMLElement, by: number, due?: number]>) {
  for (const [was, by, due = by] of moves) {
    const r = now(was);
    const g = glides.get(r);
    if (!g) continue;
    if (!r.isConnected) {
      drop(r, g);
      continue;
    }
    if (Math.abs(by) >= 0.01 || Math.abs(due) >= 0.01) shift(g, -by, -due);
    if (home(g) && g.anim.playState === 'finished') drop(r, g);
  }
}
/** The layout has just moved each row by this much: it glides there from where it showed. */
export function glideAfter(moves: Moves, ms: number) {
  for (const [was, by] of moves) {
    if (Math.abs(by) < 0.5) continue;
    const r = now(was);
    const g = glides.get(r);
    start(r, (g ? shown(g) : 0) - by, g?.to ?? 0, ms, 0);
  }
}
