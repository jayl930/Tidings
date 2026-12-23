import { dbg } from '../debug';
import { listViewTop } from './snapshot';

/*
 * Right split, narrow list (a small window, or Gmail's Calendar or Keep side
 * panel open): while no email is open we hide the empty pane and the list
 * has the whole width, one line a row. An email opening shows the pane and
 * the list goes narrow, so Gmail's rows wrap to two or three lines. The list
 * kept its scroll, so the row just clicked moved down by every row above it
 * growing, out of sight for a row in the lower half (live 2026-12-19, Q63:
 * clicked at 560px, the row went to 1122px in a 958px window). Closing it
 * moved it back up the same way.
 *
 * The row being opened or closed is noted when the person acts on it (a
 * press on a row, any key: the list's cursor row), and kept where it was
 * when the list's rows change shape: the list scrolls by what the row moved.
 */

const ROWS = 'div[role="main"]:not([id]) tr.zA';
const FRESH_MS = 10_000;

let anchor: { row: HTMLElement; top: number; at: number } | null = null;

const shown = (r: HTMLElement) => r.offsetParent !== null;

function cursorRow(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`${ROWS}.btb`)].find(shown) ?? null;
}

function note(row: HTMLElement | null) {
  anchor = row && shown(row) ? { row, top: row.getBoundingClientRect().top, at: performance.now() } : anchor;
  // The list's shape as it stands: known for the first open or close at this width too (measured just now anyway).
  if (row && learning === undefined) learnWrap();
}

function scroller(row: HTMLElement): HTMLElement | null {
  for (let n = row.parentElement; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

/*
 * Gmail wraps the rows a little later, not in the frame the pane shows: it
 * sets a class on the list (.ae4) ~60ms after our layout (live 2026-12-19,
 * 1.0.289: the row went 642 -> 1122px at +297ms, our layout ran at +235ms).
 * So the row is watched for a while and put back whenever its height
 * changes; a ResizeObserver runs before the frame paints.
 */
const WATCH_MS = 1500;
let watching: { ro: ResizeObserver; timer: ReturnType<typeof setTimeout> } | null = null;

function unwatch() {
  if (!watching) return;
  watching.ro.disconnect();
  clearTimeout(watching.timer);
  watching = null;
}

export function watchListAnchor(): () => void {
  const down = (e: PointerEvent) => {
    const t = e.target;
    if (t instanceof Element) note(t.closest<HTMLElement>(ROWS));
  };
  const key = (e: KeyboardEvent) => {
    if (e.isTrusted) note(cursorRow());
  };
  // The list scrolled (wheel, or Gmail keeping its cursor in sight): the row is where it is now. Not
  // while the rows change shape: the list shrinking under its scroll position scrolls it too.
  const scrolled = (e: Event) => {
    const a = anchor;
    if (a && !watching && a.row.isConnected && e.target instanceof Node && e.target.contains(a.row)) a.top = a.row.getBoundingClientRect().top;
  };
  // The person scrolls the list meanwhile: theirs from now on.
  const wheel = () => {
    unwatch();
    const a = anchor;
    if (a?.row.isConnected) requestAnimationFrame(() => (a.top = a.row.getBoundingClientRect().top));
  };
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('keydown', key, true);
  document.addEventListener('scroll', scrolled, true);
  window.addEventListener('wheel', wheel, { capture: true, passive: true });
  return () => {
    window.removeEventListener('wheel', wheel, true);
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('keydown', key, true);
    document.removeEventListener('scroll', scrolled, true);
    unwatch();
    clearTimeout(learning);
    anchor = null;
  };
}

function putBack(a: { row: HTMLElement; top: number }): void {
  if (!a.row.isConnected || !shown(a.row)) return;
  const d = a.row.getBoundingClientRect().top - a.top;
  const s = scroller(a.row);
  if (!s) return;
  if (Math.abs(d) >= 1) {
    const from = s.scrollTop;
    s.scrollTop = from + d; // the browser keeps it in range; the row's place stays the goal
    dbg('list rows changed shape: row kept in place, scrolled', Math.round(s.scrollTop - from));
  }
  inSight(a.row, s);
}

/*
 * Horizontal split (Q103, live 2026-12-20): the list stands above the pane.
 * While no email is open we hide the empty pane and the list has the whole
 * height; an email opening shows the pane under it and the list gets short.
 * Kept where it was, the row opened low in the list (→ on row 14) stood
 * behind the pane: Gmail's own list is always short there and keeps its
 * cursor row in sight. So the row also stays inside the list's visible part.
 */
function inSight(row: HTMLElement, s: HTMLElement) {
  const r = row.getBoundingClientRect();
  const bottom = s.getBoundingClientRect().bottom;
  const top = listViewTop(s);
  if (bottom - top < r.height) return;
  const by = r.bottom > bottom ? r.bottom - bottom : r.top < top ? r.top - top : 0;
  if (Math.abs(by) < 1) return;
  const from = s.scrollTop;
  s.scrollTop = from + by;
  dbg('open row behind the pane: list scrolled', Math.round(s.scrollTop - from));
}

/*
 * In that ~60ms the list stood narrow with one-line rows, their text cut off,
 * and then every row grew: opening an email moved the list twice, and closing
 * it too (live 2026-12-22, 1.0.421, Q273). Gmail's class goes by the list's
 * width: known for that width, it is set here in the same frame, and
 * Gmail finds it already there.
 */
const WRAP = 'Zs';
const lists = () => [...document.querySelectorAll<HTMLElement>('div[role="main"]:not([id]) .ae4')].filter((l) => l.offsetWidth > 0);
/** The widest list seen with its rows wrapped, and the narrowest without (from live: Gmail leaves the class as it is set here). */
let wrapsTo = 505;
let plainFrom = 886;
function learnWrap() {
  for (const l of lists()) {
    const w = l.offsetWidth;
    if (l.classList.contains(WRAP)) {
      wrapsTo = Math.max(wrapsTo, w);
      if (plainFrom <= w) plainFrom = Infinity; // Gmail's settings changed: from here on
    } else {
      plainFrom = Math.min(plainFrom, w);
      if (wrapsTo >= w) wrapsTo = 0;
    }
  }
}
function wrapNow() {
  for (const l of lists()) {
    const w = l.offsetWidth;
    if (w > wrapsTo && w < plainFrom) continue;
    if (l.classList.contains(WRAP) !== w <= wrapsTo) l.classList.toggle(WRAP, w <= wrapsTo);
  }
}
let learning: ReturnType<typeof setTimeout> | undefined;

/**
 * An email opened or closed in a split, in the frame it shows: keep the row
 * noted last where it was, now and while Gmail re-wraps the rows, and in
 * the part of the list still in sight.
 */
export function keepListAnchor() {
  wrapNow();
  clearTimeout(learning);
  learning = setTimeout(() => {
    learning = undefined;
    learnWrap();
  }, 500);
  const a = anchor;
  if (!a || !a.row.isConnected || !shown(a.row) || performance.now() - a.at > FRESH_MS) return;
  putBack(a);
  unwatch();
  let h = a.row.getBoundingClientRect().height;
  const ro = new ResizeObserver(() => {
    if (anchor !== a) return unwatch();
    const now = a.row.getBoundingClientRect().height;
    if (now === h) return;
    h = now;
    putBack(a);
  });
  ro.observe(a.row);
  watching = { ro, timer: setTimeout(unwatch, WATCH_MS) };
}
