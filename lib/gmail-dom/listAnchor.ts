import { dbg } from '../debug';
import { glideAfter } from './rowGlide';
import { listViewTop } from './snapshot';
import { GLIDE_MS } from './splitGlide';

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

/** `list`: each row of its list, how far it lies from the row noted, and the rows' height. */
type List = { rows: HTMLElement[]; from: number[]; height: number };
type Anchor = { row: HTMLElement; top: number; at: number; list: List | null };
let anchor: Anchor | null = null;

const shown = (r: HTMLElement) => r.offsetParent !== null;

/** Where the layout has a row, whatever glide it shows in (a rect has the glide in it). */
function topOf(r: HTMLElement): number {
  const p = r.offsetParent as HTMLElement | null;
  return p ? p.getBoundingClientRect().top + p.clientTop - p.scrollTop + r.offsetTop : r.getBoundingClientRect().top;
}

function listOf(row: HTMLElement): List {
  const rows = [...(row.parentElement?.children ?? [])].filter((r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && shown(r));
  const top = row.offsetTop;
  return { rows, from: rows.map((r) => r.offsetTop - top), height: row.offsetHeight };
}

function cursorRow(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`${ROWS}.btb`)].find(shown) ?? null;
}

function note(row: HTMLElement | null) {
  anchor = row && shown(row) ? { row, top: topOf(row), at: performance.now(), list: listOf(row) } : anchor;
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
    if (a && !watching && a.row.isConnected && e.target instanceof Node && e.target.contains(a.row)) a.top = topOf(a.row);
  };
  // The person scrolls the list meanwhile: theirs from now on.
  const wheel = () => {
    unwatch();
    const a = anchor;
    if (a?.row.isConnected) requestAnimationFrame(() => (a.top = topOf(a.row)));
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
    over?.();
    anchor = null;
  };
}

function putBack(a: { row: HTMLElement; top: number }): void {
  if (!a.row.isConnected || !shown(a.row)) return;
  const d = topOf(a.row) - a.top;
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
  const at = topOf(row);
  const r = { top: at, height: row.offsetHeight, bottom: at + row.offsetHeight };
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
/**
 * The list's width with its scrollbar, if it has one. Without, the same list
 * was 16px narrower on a close, while its tall rows still scrolled (870px, 886
 * known), so its width read as one not seen yet: the rows stood tall at the
 * list's full width for 60-110ms (live 2026-12-23, 1.0.426).
 */
const widthOf = (list: HTMLElement) => (boxOf(list) ?? list).offsetWidth;
/** The widest list seen with its rows wrapped, and the narrowest without (from live: Gmail leaves the class as it is set here). */
let wrapsTo = 505;
let plainFrom = 886;
function learnWrap() {
  for (const l of lists()) {
    const w = widthOf(l);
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
    const w = widthOf(l);
    if (w > wrapsTo && w < plainFrom) continue;
    if (l.classList.contains(WRAP) !== w <= wrapsTo) l.classList.toggle(WRAP, w <= wrapsTo);
  }
}
let learning: ReturnType<typeof setTimeout> | undefined;

/*
 * One line a row beside no email, three beside one: in that frame every row
 * but the one opened stood somewhere else at once (the row 9 above it 360px
 * up), while the list itself still glided to its place. It read as a stutter
 * (Jay 2026-12-23). The layout still changes once; the rows then go from where
 * they were to where they are, on the list's own clock (splitGlide).
 */
let over: (() => void) | null = null;
function glideRows(a: Anchor, was: List, wasTop: number) {
  const now = listOf(a.row);
  if (now.height === was.height || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Another list by now (a row left, Gmail drew it again): nothing to go from.
  if (now.rows.length !== was.rows.length || now.rows.some((r, i) => r !== was.rows[i])) return;
  const top = topOf(a.row);
  const from = (i: number) => wasTop + was.from[i]!;
  const to = (i: number) => top + now.from[i]!;
  const seen = (y: number, h: number) => y < innerHeight && y + h > 0;
  const moving = now.rows.map((r, i) => ({ r, by: to(i) - from(i), i })).filter(({ i }) => seen(from(i), was.height) || seen(to(i), now.height));
  over?.();
  const undo: (() => void)[] = [];
  const set = (el: HTMLElement, styles: Record<string, string>) => {
    for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v, 'important');
    undo.push(() => Object.keys(styles).forEach((k) => el.style.removeProperty(k)));
  };
  if (now.height > was.height) {
    // The rows start closer together than they are tall: each lies over the lower lines of the one
    // above it until it has moved off them. Our rows have no colour of their own (skin): the card's.
    const card = colourBehind(a.row);
    const looks = moving.map(({ r }) => getComputedStyle(r).backgroundColor);
    moving.forEach(({ r }, i) => {
      const own = looks[i]!;
      const bare = clear(own);
      // will-change: a row that stays put is drawn in the rows' order too, not under the one above it.
      set(r, { transition: 'none', 'will-change': 'transform', background: bare ? card : `linear-gradient(${own}, ${own}), ${card}`, ...(bare ? { 'border-radius': '0' } : {}) });
    });
  } else {
    // Rows still below their place count as the list's length: a list that fits got a scrollbar for as long
    // as they glide, which took its 15px from every row.
    const box = boxOf(a.row);
    if (box && box.scrollHeight <= box.clientHeight) set(box, { 'overflow-y': 'hidden' });
  }
  glideAfter(moving.map(({ r, by }) => [r, by] as const), GLIDE_MS);
  const timer = setTimeout(() => over?.(), GLIDE_MS + 60);
  over = () => {
    over = null;
    clearTimeout(timer);
    for (const u of undo) u();
  };
}
const clear = (c: string) => c === 'transparent' || /[,/]\s*0\)$/.test(c);
function colourBehind(row: HTMLElement): string {
  for (let n = row.parentElement; n; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    if (!clear(c)) return c;
  }
  return '#fff';
}
/** The box the list scrolls in, or would if it were longer. */
function boxOf(el: HTMLElement): HTMLElement | null {
  for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
  }
  return null;
}

/**
 * An email opened or closed in a split, in the frame it shows: keep the row
 * noted last where it was, now and while Gmail re-wraps the rows, and in
 * the part of the list still in sight.
 */
export function keepListAnchor() {
  // Once Gmail has sized its panes (nudgeGmailLayout, asked for just before, does it in a microtask):
  // the list has its new width then, and the page is laid out once.
  queueMicrotask(keepNow);
}
function keepNow() {
  wrapNow();
  clearTimeout(learning);
  learning = setTimeout(() => {
    learning = undefined;
    learnWrap();
  }, 500);
  const a = anchor;
  if (!a || !a.row.isConnected || !shown(a.row) || performance.now() - a.at > FRESH_MS) return;
  let was = a.list;
  let wasTop = a.top;
  const settle = () => {
    putBack(a);
    if (was) glideRows(a, was, wasTop);
    was = listOf(a.row);
    wasTop = topOf(a.row);
  };
  settle();
  unwatch();
  let h = a.row.offsetHeight;
  const ro = new ResizeObserver(() => {
    if (anchor !== a) return unwatch();
    const now = a.row.offsetHeight;
    if (now === h) return;
    h = now;
    settle();
  });
  ro.observe(a.row);
  watching = { ro, timer: setTimeout(unwatch, WATCH_MS) };
}
