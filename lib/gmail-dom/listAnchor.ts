import { dbg } from '../debug';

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
}

function scroller(row: HTMLElement): HTMLElement | null {
  for (let n = row.parentElement; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

export function watchListAnchor(): () => void {
  const down = (e: PointerEvent) => {
    const t = e.target;
    if (t instanceof Element) note(t.closest<HTMLElement>(ROWS));
  };
  const key = (e: KeyboardEvent) => {
    if (e.isTrusted) note(cursorRow());
  };
  // The list scrolled (wheel, or Gmail keeping its cursor in sight): the row is where it is now.
  const scrolled = (e: Event) => {
    const a = anchor;
    if (a && a.row.isConnected && e.target instanceof Node && e.target.contains(a.row)) a.top = a.row.getBoundingClientRect().top;
  };
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('keydown', key, true);
  document.addEventListener('scroll', scrolled, true);
  return () => {
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('keydown', key, true);
    document.removeEventListener('scroll', scrolled, true);
    anchor = null;
  };
}

/**
 * An email opened or closed in the right split, in the frame it shows: put
 * the row noted last back where it was. Nothing to do when the rows kept
 * their shape (a wide list).
 */
export function keepListAnchor() {
  const a = anchor;
  if (!a || !a.row.isConnected || !shown(a.row) || performance.now() - a.at > FRESH_MS) return;
  const d = a.row.getBoundingClientRect().top - a.top;
  if (Math.abs(d) < 1) return;
  const s = scroller(a.row);
  if (!s) return;
  const from = s.scrollTop;
  s.scrollTop = from + d;
  a.top = a.row.getBoundingClientRect().top;
  dbg('list rows changed shape: row kept in place, scrolled', Math.round(s.scrollTop - from));
}
