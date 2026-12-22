/*
 * e and # on one row, as one motion rather than select-then-act. Gmail's e needs the row
 * ticked, and Gmail keeps it ticked and blue for ~0.7s before it drops it.
 * So the row slides out at once, its tick and selection never show, the
 * rows below close up, and Gmail's own removal happens out of sight.
 */
import { dbg } from '../debug';
import { sendPageKey } from '../probe/observe';
import { coverToolbar, coverToolbarPlain, listScroller, listViewTop, noteBackIn } from '../gmail-dom/snapshot';
import { listHash } from '../gmail-dom/hash';
import { noteRowsOut } from '../gmail-dom/reader';
import { noteUndoRows, undoOfferedFor, undoRows } from '../gmail-dom/undoOffer';
import { keepThemeVars } from '../gmail-dom/themeVars';
import { isTicked, lookUnticked } from '../gmail-dom/quietTick';
import { pressBox, stepCursor } from '../gmail-dom/cursor';

// Attributes, not classes: Gmail rewrites a row's className when it ticks it.
const OUT = 'data-gb-out';
const CLOSE_ATTR = 'data-gb-close';
const GHOST = 'gb-row-ghost';
const STYLE_ID = 'gmail-bundles-rowout-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FADE = 170;
const CLOSE = 200;
/*
 * The rows below start closing up while the row is still fading, so leaving
 * is one motion: fade, a still frame and then the close read as two steps
 * ("tick tick", Jay 2026-12-21). Only the look starts early; Gmail's cursor
 * still moves on once the row has faded (FADE).
 */
const CLOSE_AT = 50;
/*
 * The glide is set at once with a CSS delay, not a timer: Gmail is busy for
 * ~0.1s right after e (live 2026-12-21, 1.0.366), so a 50ms timer ran only
 * once the fade was over and the rows still moved in two steps. The browser
 * runs both transitions off the main thread, whatever Gmail does meanwhile.
 */
const LATE = 'late';

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const R = `div[role="main"]:not(#gb-snap) tr.zA[${OUT}]`;
  /*
   * The slide out is on `translate`, the glide up on `transform`: a row can do
   * both. e on a row still gliding up for the row before it (e e, ~0.2s apart)
   * had the glide's transition only, so it vanished in one frame, and the end
   * of that glide moved it a row up (live 2026-12-22, QA Q148).
   */
  const LEAVE = 'opacity 160ms ease, translate 240ms cubic-bezier(.3,0,.8,.15)';
  st.textContent = `
${R} { opacity: 0 !important; translate: 32px 0; pointer-events: none; transition: ${LEAVE} !important; }
${R}, ${R} > td, ${R}::after { background: transparent !important; box-shadow: none !important; }
${R} [role="checkbox"][aria-checked="true"] { visibility: hidden !important; }
div[role="main"]:not(#gb-snap) tr.zA[${CLOSE_ATTR}] { transition: transform ${CLOSE}ms cubic-bezier(.2,0,0,1) !important; }
div[role="main"]:not(#gb-snap) tr.zA[${CLOSE_ATTR}="${LATE}"] { transition-delay: ${CLOSE_AT}ms !important; }
${R}[${CLOSE_ATTR}] { transition: ${LEAVE}, transform ${CLOSE}ms cubic-bezier(.2,0,0,1) !important; }
${R}[${CLOSE_ATTR}="${LATE}"] { transition-delay: 0ms, 0ms, ${CLOSE_AT}ms !important; }
div.${GHOST} { position: fixed; z-index: 5; pointer-events: none; overflow: hidden;
  transition: opacity ${FADE}ms ease, transform 240ms cubic-bezier(.3,0,.8,.15); }
div.${GHOST} table { width: 100%; border-collapse: collapse; table-layout: fixed; }
@media (prefers-reduced-motion: reduce) { ${R} { transition: none !important; translate: none; } }`;
  document.head.append(st);
}

const pending = new Set<HTMLElement>();
const rowIdOf = (r: Element) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? null;

/*
 * Gmail at times draws a row again as a new element while it is on its way
 * out: in No label, a label just put on redraws the row with its chip
 * (~190ms) before the list is searched again (~2.4s). The new row had no
 * mark, so it came back into view for those 2s (QA Q34b, live 2026-12-18).
 * The new row takes the old one's place: hidden the same way, tracked instead.
 */
const replaced = new WeakMap<HTMLElement, HTMLElement>();
/** The row now standing for `r` (itself, or the one Gmail drew in its place). */
/**
 * How far the rows under a row move up when it goes: to the next row's top
 * (the table's border spacing included), or its height when it is the last.
 */
function pitch(row: HTMLElement): number {
  const b = row.getBoundingClientRect();
  let n = row.nextElementSibling;
  while (n && !(n instanceof HTMLElement && n.matches('tr.zA') && n.offsetParent)) n = n.nextElementSibling;
  const t = n?.getBoundingClientRect().top;
  return t !== undefined && t > b.top ? t - b.top : b.height;
}

/*
 * At the end of a scrolled list the rows can't close up: once the gap goes,
 * the browser pulls the scroll back to the shorter list's end and every row
 * in view comes down instead. The rows below had glided up a row and then
 * the whole list snapped down a row: a glide, then a jump (QA Q135, live
 * 2026-12-21). What the scroll will lose is how far the rows above come down;
 * the rows below go up by the rest. Then the end lands where it already is.
 */
function endPull(row: HTMLElement, h: number): number {
  const s = listScroller();
  if (!s || !s.contains(row)) return 0;
  return Math.max(0, Math.min(h, Math.round(s.scrollTop - (s.scrollHeight - s.clientHeight - h))));
}
const scrollNow = () => listScroller()?.scrollTop ?? 0;
const shownRows = (tbody: Element | null, but: HTMLElement[]) =>
  [...(tbody?.children ?? [])].filter(
    (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && !but.includes(r) && !!r.offsetParent,
  );

/*
 * Two rows leaving within a quarter second (e, e): the second row's glide
 * was set over the first one's, and the first one's end then wiped it, so
 * the rows below sat still and jumped up a row when the second row went
 * (QA Q137, 2026-12-21). Each move adds to the offset a row already has,
 * and remembers whose it is: a move ending takes off only its own share,
 * and leaves a later move's glide going.
 */
const goal = new Map<HTMLElement, { y: number; by: object; from: number; at: number; delay: number }>();
const m42 = (r: HTMLElement) => new DOMMatrix(getComputedStyle(r).transform).m42;
/** The close's easing, cubic-bezier(.2,0,0,1): its y for a time fraction x. */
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
 * Where a gliding row shows now. Not its computed style: the browser runs
 * the glide off the main thread, and the page's clock only moves at a frame.
 * Gmail's delete takes the row out inside a long task (live 2026-12-21,
 * Q140: no frame from the key to 0.25s): the computed style still said the
 * glide had not started, the rows below were put back there and glided a
 * second time, a step down and up again.
 */
function shownY(r: HTMLElement): number {
  const g = goal.get(r);
  if (!g) return m42(r);
  const p = (performance.now() - g.at - g.delay) / CLOSE;
  return p <= 0 ? g.from : p >= 1 ? g.y : g.from + (g.y - g.from) * ease(p);
}
function setGoal(r: HTMLElement, y: number, by: object, from: number, delay = 0) {
  goal.set(r, { y, by, from, at: performance.now(), delay });
}
/*
 * Rows sent on from where they show: every start is written first, then one
 * layout, then every goal. A layout per row (57 rows, ~4ms each with an email
 * open) froze the page ~0.23s at the second of two quick e, and again as the
 * first one's glide ended (live 2026-12-22, QA Q149).
 */
function sendOn(moves: { r: HTMLElement; from: number; y: number; by: object }[]) {
  if (!moves.length) return;
  for (const { r, from } of moves) {
    r.removeAttribute(CLOSE_ATTR);
    r.style.setProperty('transform', `translateY(${from}px)`);
  }
  void moves[0]!.r.offsetWidth;
  for (const { r, from, y, by } of moves) {
    r.setAttribute(CLOSE_ATTR, '');
    r.style.setProperty('transform', `translateY(${y}px)`);
    setGoal(r, y, by, from);
  }
}
/** Moves `rows` on by `dy`, from where they are going now (late: after CLOSE_AT). */
function glideBy(rows: HTMLElement[], dy: number, by: object, late: boolean) {
  const on: Parameters<typeof sendOn>[0] = [];
  for (const r of rows) {
    const had = goal.get(r);
    if (had) {
      // On from where it shows, not from the page's (maybe stale) idea of it.
      on.push({ r, from: shownY(r), y: had.y + dy, by });
      continue;
    }
    r.setAttribute(CLOSE_ATTR, late ? LATE : '');
    r.style.setProperty('transform', `translateY(${dy}px)`);
    setGoal(r, dy, by, 0, late ? CLOSE_AT : 0);
  }
  sendOn(on);
}
/**
 * The move `by` is over: its row is out of the layout now, which has moved
 * each row by its `dy`. Its own rows stand still where they are; a row a
 * later move is gliding keeps going, less what the layout took over.
 */
function settle(rows: HTMLElement[], by: object, dy: (r: HTMLElement) => number) {
  const on: Parameters<typeof sendOn>[0] = [];
  for (const r of rows) {
    const g = goal.get(r);
    if (g && g.by !== by) {
      on.push({ r, from: shownY(r) - dy(r), y: g.y - dy(r), by: g.by });
      continue;
    }
    goal.delete(r);
    r.removeAttribute(CLOSE_ATTR);
    r.style.removeProperty('transform');
  }
  sendOn(on);
}
const ownedElsewhere = (r: HTMLElement, by: object) => {
  const g = goal.get(r);
  return !!g && g.by !== by;
};

const current = (r: HTMLElement) => {
  for (let n = replaced.get(r); n; n = replaced.get(r)) r = n;
  return r;
};
let carryMo: MutationObserver | null = null;
/** The list the rows left from. */
let carryList = '';
function carryReplacements(tbody: Element | null) {
  if (!tbody) return;
  carryList = listHash();
  carryMo ??= new MutationObserver((recs) => {
    // Only a row taken out in this same change (one back later is Undo's),
    // and alone: a whole list drawn again is a new list, not a redrawn row
    // (and after z, Gmail's own list with the row back in). Unless the same
    // drawing took out for good another row on its way out: Gmail draws its
    // list again for one archive before it has done the next, and the second
    // row came back as a new element, in view for ~1.4s (two e a quarter
    // second apart, QA Q136, live 2026-12-21).
    const gone = new Set(recs.flatMap((rec) => [...rec.removedNodes]).filter((n) => n instanceof HTMLElement && n.matches('tr.zA')));
    if (!gone.size) return;
    // Another list: the last label taken off a bundle's last email, and No label
    // came up with that email hidden, one short (QA 2026-12-22, Q261).
    if (listHash() !== carryList) return;
    if (gone.size > 1) {
      const back = new Set(
        recs.flatMap((rec) => [...rec.addedNodes]).filter((n): n is HTMLElement => n instanceof HTMLElement && n.matches('tr.zA')).map(rowIdOf),
      );
      if (![...pending].some((p) => gone.has(p) && !back.has(rowIdOf(p)))) return;
    }
    for (const rec of recs) {
      for (const n of rec.addedNodes) {
        if (!(n instanceof HTMLElement) || !n.matches('tr.zA') || pending.has(n)) continue;
        const id = rowIdOf(n);
        const old = id ? [...pending].find((p) => gone.has(p) && !p.isConnected && rowIdOf(p) === id) : undefined;
        if (!old) continue;
        n.setAttribute(OUT, '');
        if (old.style.display === 'none') n.style.setProperty('display', 'none');
        pending.delete(old);
        pending.add(n);
        replaced.set(old, n);
        dbg('row out: Gmail drew the row again, kept it out');
      }
    }
  });
  carryMo.observe(tbody, { childList: true });
}

/*
 * Gmail's list toolbar swaps to its bulk actions (Archive, Spam, Delete...)
 * while a row is ticked: for the ~0.7s between our x and Gmail taking the
 * row away, Gmail's own icons showed above the list on every e and d (Jay
 * 2026-12-17). The toolbar keeps the look it had (a copy over it, as for
 * the label picker), until no row we ticked is ticked or on the page.
 */
let uncover: (() => void) | null = null;
const holders = new Set<object>();
const tickedRow = (r: Element) =>
  r.classList.contains('x7') || r.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true';
/**
 * Keep the list toolbar's look until `over()` is true (or `max` ms). Call
 * just before ticking. Several holds share one copy; the last one out drops it.
 */
export function holdToolbarUntil(over: () => boolean, max = 4000) {
  if (!uncover) uncover = coverToolbar();
  const me = {};
  holders.add(me);
  const t0 = performance.now();
  const poll = () => {
    if (!over() && performance.now() - t0 < max) {
      setTimeout(poll, 30);
      return;
    }
    holders.delete(me);
    if (holders.size) return;
    // Two frames, so Gmail's plain toolbar is painted before the copy goes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (holders.size) return;
        uncover?.();
        uncover = null;
      }),
    );
  };
  // Gmail ticks on the keys sent right after this: look from the next turn.
  setTimeout(poll, 30);
}
/** Until Gmail ticked the row and no row is ticked any more (or never ticked within 1s). */
function holdToolbar(row: HTMLElement) {
  const t0 = performance.now();
  let seen = false;
  const anyTicked = () => [...document.querySelectorAll('div[role="main"]:not([id]) tr.zA')].some(tickedRow);
  holdToolbarUntil(() => {
    const t = anyTicked();
    if (t) seen = true;
    return seen ? !t : !row.isConnected || performance.now() - t0 > 1000;
  });
}

/*
 * Every ticked row on the page is on its way out: the list shows no tick, so
 * the toolbar is Gmail's plain one until Gmail drops them (QA Q74). A row
 * ticked again, still in the list, and it is Gmail's bulk toolbar at once.
 */
let plainOff: (() => void) | null = null;
function plainToolbarWhileOut() {
  if (plainOff) return;
  const ticked = () => [...document.querySelectorAll<HTMLElement>('div[role="main"]:not([id]) tr.zA')].filter(tickedRow);
  const t = ticked();
  if (!t.length || !t.every(isOut)) return;
  const off = coverToolbarPlain();
  if (!off) return;
  plainOff = off;
  dbg('row out: plain toolbar while Gmail drops the ticked rows');
  const t0 = performance.now();
  const poll = () => {
    const now = ticked();
    if (now.length && now.every(isOut) && performance.now() - t0 < 4000) {
      setTimeout(poll, 30);
      return;
    }
    // Two frames, so Gmail's own toolbar is painted before the copy goes.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        plainOff?.();
        plainOff = null;
      }),
    );
  };
  setTimeout(poll, 30);
}

/** A row sliding out or slid out, that Gmail hasn't taken away yet. */
export const isOut = (r: Element) => r.hasAttribute(OUT);
/** Gmail still has a row on its way out ticked: what it is told now is about that one too. */
const leavingTicked = () => [...pending].some((r) => current(r).isConnected && tickedNow(current(r)));
/**
 * Gmail can keep such a row ticked for seconds, or until its list is loaded
 * again: a label put on the next email went on the archived one too (QA
 * 2026-12-22, Q240). Its e is in long before `ms`: then the tick goes.
 */
export async function untickLeaving(still: () => boolean, ms = 700) {
  const t0 = performance.now();
  while (leavingTicked() && still() && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20));
  if (!still()) return;
  for (const r of pending) if (current(r).isConnected && tickedNow(current(r))) pressBox(current(r));
}
/** Some row of ours is on its way out (shown or already hidden) and Gmail still has it. */
export const rowsLeaving = () => [...pending].some((r) => current(r).isConnected);

/**
 * Rows leaving with Gmail's cursor on them: we move the cursor on once the
 * row has faded (close() below). A key in that gap must not make a cursor of
 * its own (j): with ours, it went two rows down (QA Q141).
 */
const cursorLeaving = new Set<object>();
export const cursorMovingOn = () => cursorLeaving.size > 0;

/** Ends `mine` once Gmail's cursor is on a row other than `from` (or after 300ms). */
function untilCursorLands(from: HTMLElement, mine: object) {
  const t0 = performance.now();
  const look = () => {
    const at = document.querySelector('div[role="main"]:not(#gb-snap) tr.zA.btb');
    if ((at && at !== from && !isOut(at)) || performance.now() - t0 > 300) cursorLeaving.delete(mine);
    else setTimeout(look, 10);
  };
  look();
}

/**
 * Put rows Gmail kept (Undo, or an action that didn't take) back as they were.
 * Returns the ids of rows still in Gmail's list: z came before Gmail took them
 * away, and it still does after the Undo (~0.5s on, live 2026-12-19) until its
 * list is searched again.
 * Only those the Undo is about, when that is known: e, e, z put the first
 * email's row back too while Gmail still had it, and the bundle's count went
 * up by two, then down by one ~2s later (QA 2026-12-22, Q260).
 */
export function restoreRows(): string[] {
  const about = undoRows()?.ids;
  const back = [...pending].filter((r) => !about || about.includes(rowIdOf(r) ?? ''));
  for (const r of back) {
    r.removeAttribute(OUT);
    r.style.removeProperty('display');
  }
  rowsBackIn(back);
  const kept: string[] = [];
  for (const r of back) {
    const id = r.isConnected ? rowIdOf(r) : null;
    if (id) kept.push(id);
    pending.delete(r);
  }
  document.querySelectorAll(`.${GHOST}`).forEach((g) => g.remove());
  return kept;
}

/**
 * Slide `row` out now; `act` sends Gmail's keys (x then e or #) in the same
 * tick, while the row still has focus. Then the rows below close the gap.
 * `ticks` false: `act` ticks nothing (Gmail already did the work).
 */
/*
 * Gmail runs a key a little after it (live 2026-12-18: x ticked the row
 * 55ms later, * n cleared ticks 77ms later), and keeps a row it is archiving
 * ticked until the row goes (~0.9s). An e on the next row before then would
 * take that one along again (two in one action, and Undo brings both back),
 * so the ticks are cleared first (* n). Sent in one burst with the next x and
 * e, Gmail cleared the new tick too and archived nothing: 3 quick e archived
 * 2 (QA Q16). So each row's keys wait until the earlier row's tick is in and
 * then cleared; the row itself slides out at once.
 */
const tickedNow = (r: Element) => !!r.querySelector('[role="checkbox"][aria-checked="true"]');
let queue: Promise<void> = Promise.resolve();
function waitFor(done: () => boolean, max: number): Promise<void> {
  const t0 = performance.now();
  return new Promise((resolve) => {
    const poll = () => (done() || performance.now() - t0 > max ? resolve() : void setTimeout(poll, 8));
    poll();
  });
}
function queueAct(row: HTMLElement, act: () => void, ticks: boolean) {
  const others = () => [...pending].some((r) => r !== row && r.isConnected && tickedNow(r));
  queue = queue.then(async () => {
    // Nothing of ours to come (a label's row, Gmail at work already): clearing took that row's own tick, and the label went on nothing (Q236).
    if (ticks && others()) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await waitFor(() => !others(), 600);
    }
    act();
    // The next row's keys go once Gmail has ticked this one (or it is gone).
    if (ticks) await waitFor(() => tickedNow(row) || !row.isConnected, 300);
  }).catch(() => {});
}

/**
 * A key of Gmail's about the open email or the cursor's row, right after rows
 * went out: while Gmail has those ticked, it is about them. e, → and e again:
 * the second email left our list and stayed in the inbox (QA 2026-12-22, Q255).
 * Their ticks go first, by its key (a click would move its cursor there).
 * Returns false with none ticked: Gmail can have the key as it is.
 */
export function ticksOffFirst(send: () => void): boolean {
  if (!leavingTicked()) return false;
  queue = queue.then(async () => {
    if (leavingTicked()) {
      dbg('row out: Gmail still has it ticked, cleared first');
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await waitFor(() => !leavingTicked(), 600);
    }
    send();
  }).catch(() => {});
  return true;
}

export function rowOut(row: HTMLElement, act: () => void, ticks = true, moveCursor = true) {
  installStyle();
  noteRowsOut([row]);
  noteUndoRows([row]);
  // Read before anything changes: a read after a change lays the page out again (Q200).
  const r0 = row.getBoundingClientRect();
  // What the row takes in the list: its height and the spacing to the next row.
  const step0 = pitch(row);
  const scrollAt0 = scrollNow();
  row.setAttribute(OUT, '');
  pending.add(row);
  const tbody = row.parentElement;
  const mine = {};
  if (moveCursor && row.classList.contains('btb')) {
    cursorLeaving.add(mine);
    // Never longer than Gmail takes to drop the row.
    setTimeout(() => cursorLeaving.delete(mine), 1500);
  }
  plainToolbarWhileOut();
  // Before the observer below, so a redrawn row is known as one when it looks.
  carryReplacements(tbody);
  // Gmail takes a deleted row out at once (~50ms), before our fade is done,
  // and the rows below jump up. When it goes early, a copy fades out where
  // it was, over the list (Gmail clears foreign rows from its table), and the
  // rows below glide up from where they were (FLIP). Observers run before
  // paint, so the jump never shows.
  let finished = false;
  // The rows below glide up over the fading row (see CLOSE_AT).
  let slid: { below: HTMLElement[]; above: HTMLElement[]; end: number; scroll: number } | null = null;
  const t0 = performance.now();
  const me = {};
  // How far this move has taken each row (its share of the row's offset).
  const share = new Map<HTMLElement, number>();
  const mo = new MutationObserver((recs) => {
    if (replaced.has(row)) row = current(row);
    if (finished || row.isConnected) return;
    if (!recs.some((r) => [...r.removedNodes].includes(row)) || !tbody) return;
    finished = true;
    mo.disconnect();
    pending.delete(row);
    // Gmail took the row out: its cursor went on with it.
    cursorLeaving.delete(mine);
    const k = Math.min(1, (performance.now() - t0) / FADE);
    const ghost = document.createElement('div');
    ghost.className = GHOST;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = `left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px;opacity:${1 - k};transform:translateX(${Math.round(32 * k)}px)`;
    const table = document.createElement('table');
    table.className = row.closest('table')?.className ?? '';
    const tb = document.createElement('tbody');
    const copy = row.cloneNode(true) as HTMLElement;
    copy.removeAttribute(OUT);
    copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    copy.removeAttribute('id');
    tb.append(copy);
    table.append(tb);
    ghost.append(table);
    keepThemeVars(ghost);
    // Under a copy of the list the row left the copy already (e there): not a second time, over it.
    if (document.body.classList.contains('gb-snap')) ghost.style.visibility = 'hidden';
    document.body.append(ghost);
    // Already gliding (CLOSE_AT): they go on from where they are now. The
    // list end may have pulled the scroll back (endPull): every row came down by that.
    const now = new Map<HTMLElement, number>();
    const pulled = Math.max(0, (slid?.scroll ?? scrollAt0) - scrollNow());
    let above: HTMLElement[] = [];
    let below: HTMLElement[];
    if (slid) {
      // A later move's rows: Gmail's removal did this move's share.
      const later = [...slid.below, ...slid.above].filter((r) => ownedElsewhere(r, me));
      settle(later, me, (r) => share.get(r) ?? 0);
      for (const r of [...slid.below, ...slid.above]) {
        if (later.includes(r)) continue;
        now.set(r, shownY(r));
        goal.delete(r);
        r.removeAttribute(CLOSE_ATTR);
        r.style.removeProperty('transform');
      }
      below = slid.below.filter((r) => r.isConnected && !later.includes(r));
      above = slid.above.filter((r) => r.isConnected && !later.includes(r));
      slid = null;
    } else {
      below = [...tbody.children].filter(
        (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && r.getBoundingClientRect().top >= r0.top + pulled - 1,
      );
    }
    for (const r of below) r.style.setProperty('transform', `translateY(${step0 - pulled + (now.get(r) ?? 0)}px)`);
    for (const r of above) r.style.setProperty('transform', `translateY(${(now.get(r) ?? 0) - pulled}px)`);
    void ghost.offsetWidth;
    ghost.style.opacity = '0';
    ghost.style.transform = 'translateX(32px)';
    for (const r of [...below, ...above]) {
      r.setAttribute(CLOSE_ATTR, '');
      r.style.setProperty('transform', 'translateY(0)');
    }
    for (const r of below) setGoal(r, 0, me, step0 - pulled + (now.get(r) ?? 0));
    for (const r of above) setGoal(r, 0, me, (now.get(r) ?? 0) - pulled);
    setTimeout(() => ghost.remove(), Math.max(60, FADE * (1 - k)) + 40);
    setTimeout(() => {
      settle([...below, ...above].filter((r) => !ownedElsewhere(r, me)), me, () => 0);
    }, CLOSE + 20);
  });
  if (tbody) mo.observe(tbody, { childList: true });
  let acted = false;
  queueAct(row, () => {
    acted = true;
    act();
  }, ticks);
  // What the slide needs is read first, then the toolbar's copy goes in, then the
  // rows move: a read after the copy styles the whole page once more (~70ms on
  // every e in a long bundle, live 2026-12-22, Q237).
  const slide = (cover: () => void) => {
    row = current(row);
    if (finished || !row.isConnected || reduced()) return cover();
    const top = row.getBoundingClientRect().top;
    const h = pitch(row);
    const pull = endPull(row, h);
    const rest = shownRows(tbody, [row]);
    const below = rest.filter((r) => r.getBoundingClientRect().top > top);
    const above = pull ? rest.filter((r) => !below.includes(r)) : [];
    const scroll = scrollNow();
    cover();
    glideBy(below, pull - h, me, true);
    glideBy(above, pull, me, true);
    for (const r of below) share.set(r, pull - h);
    for (const r of above) share.set(r, pull);
    slid = { below, above, end: performance.now() + CLOSE_AT + CLOSE, scroll };
  };
  // (Gmail gets the keys that tick the row in a later turn: queueAct.)
  slide(() => {
    if (ticks) holdToolbar(row);
  });
  const close = () => {
    // Gmail's cursor moves on only once the row's own keys are sent.
    if (!acted) return void setTimeout(close, 20);
    row = current(row);
    if (finished || !row.isConnected) {
      finished = true;
      mo.disconnect();
      cursorLeaving.delete(mine);
      if (slid) settle([...slid.below, ...slid.above], me, (r) => share.get(r) ?? 0);
      return; // Gmail took it out; the observer above did the motion
    }
    finished = true;
    mo.disconnect();
    const top = row.getBoundingClientRect().top;
    const h = pitch(row);
    // Rows shown below it (Home orders rows with CSS, so go by position).
    const below =
      slid?.below ??
      [...(tbody?.children ?? [])].filter(
        (r): r is HTMLElement => r !== row && r instanceof HTMLElement && r.matches('tr.zA') && r.getBoundingClientRect().top > top,
      );
    // Gmail keeps its cursor on the row it is archiving until the row goes,
    // ~0.7s after e: for that long no row showed the cursor and the next e
    // found no row (QA 2026-12-13). The row has faded out: move Gmail's own
    // cursor on now, to the row that takes its place (it carries the cursor
    // up with it), or up when it was the last.
    const a = document.activeElement;
    const inList = !a || a === document.body || a === row || !!a.closest('div[role="main"]');
    if (moveCursor && row.classList.contains('btb') && inList) {
      stepCursor(below.length ? 1 : -1, 'active');
      // Gmail takes that j a moment later (15-40ms): a key in between found no
      // cursor and made one of its own, two rows on (e e e archived the 1st
      // and 3rd, live 2026-12-22, QA Q146). Keys wait until it lands.
      untilCursorLands(row, mine);
    } else cursorLeaving.delete(mine);
    const pull = slid ? 0 : endPull(row, h);
    const above = slid?.above ?? (pull ? shownRows(tbody, [row, ...below]) : []);
    // In the same frame: the row goes and the browser pulls the scroll back as the rows lose their offsets.
    const done = () => {
      settle([...below, ...above], me, (r) => share.get(r) ?? 0);
      if (row.isConnected) row.style.setProperty('display', 'none');
    };
    if (reduced() || (!below.length && !above.length)) return done();
    if (slid) return void setTimeout(done, Math.max(0, slid.end - performance.now()));
    glideBy(below, pull - h, me, false);
    glideBy(above, pull, me, false);
    for (const r of below) share.set(r, pull - h);
    for (const r of above) share.set(r, pull);
    setTimeout(done, CLOSE);
  };
  setTimeout(close, reduced() ? 0 : FADE);
  showIfKept([row]);
}

const KEPT_MS = 4000;
const lastMessage = (r: HTMLElement) => r.querySelector('[data-legacy-last-message-id]')?.getAttribute('data-legacy-last-message-id') ?? '';
/**
 * Gmail drops a row it archives within a second or so. Still there after 4s,
 * the action didn't happen: it shows again. But not once Gmail offered Undo
 * for it: with an email open it took up to 3s and more, and the archived
 * row was back in the list at 4s (live 2026-12-22, Q224). In 4 of 10 it never
 * took the row out, until the list was loaded again: hidden for as long as it
 * has that row, unless a new message comes in it or its Undo is used.
 */
function showIfKept(rows: HTMLElement[], t0 = performance.now(), last = rows.map(lastMessage)) {
  setTimeout(() => {
    const kept = rows.map(current).filter((r) => r.isConnected && pending.has(r));
    if (kept.length && kept.every((r) => undoOfferedFor(rowIdOf(r)) && last.includes(lastMessage(r)))) return showIfKept(rows, t0, last);
    if (kept.length) dbg('row out: Gmail kept the row, showing it again', kept.length);
    for (const r of kept) {
      r.removeAttribute(OUT);
      r.style.removeProperty('display');
    }
    for (const r of rows) {
      pending.delete(r);
      pending.delete(current(r));
    }
  }, performance.now() - t0 < KEPT_MS ? KEPT_MS : 500);
}

/**
 * Rows Gmail itself is taking out of a bundle (ticked rows and its e, #, or
 * its Archive / Delete buttons). In a bundle (a Gmail search) Gmail keeps
 * them ~0.9s and then they pop out and the rows below jump (QA Q20,
 * 2026-12-18). They slide out at once, as on e, and the rest close up.
 */
/** keepCursor: leave Gmail's cursor where it is (with an email open, j there opens the next one). */
export function rowsOut(rows: HTMLElement[], keepCursor = false) {
  rows = rows.filter((r) => r.isConnected && !isOut(r));
  const one = rows.length === 1 ? rows[0] : undefined;
  if (one) return rowOut(one, () => {}, false, !keepCursor);
  if (!rows.length) return;
  installStyle();
  noteRowsOut(rows);
  noteUndoRows(rows);
  let lastScroll = scrollNow();
  for (const r of rows) {
    r.setAttribute(OUT, '');
    pending.add(r);
  }
  plainToolbarWhileOut();
  // Gmail's cursor on one of them stays there until Gmail takes them out (~1s):
  // → in that time opened the archived email, and the next e found no row
  // (x ↓ x e, then →, QA 2026-12-22, Q248). It moves on as after one row's e.
  const mine = {};
  const cursorOn = () => rows.map(current).find((r) => r.isConnected && r.classList.contains('btb'));
  if (!keepCursor && cursorOn()) {
    cursorLeaving.add(mine);
    setTimeout(() => cursorLeaving.delete(mine), 1500);
  }
  const moveOn = () => {
    const at = cursorOn();
    const a = document.activeElement;
    if (!cursorLeaving.has(mine) || !at || (a && a !== document.body && !a.closest('div[role="main"]'))) return void cursorLeaving.delete(mine);
    const all = [...(at.parentElement?.children ?? [])];
    const below = all.slice(all.indexOf(at) + 1).some((r) => r.matches('tr.zA') && !isOut(r));
    stepCursor(below ? 1 : -1, 'active');
    untilCursorLands(at, mine);
  };
  const tbody = rows[0]?.parentElement ?? null;
  carryReplacements(tbody);
  // The rows that stay glide up over the fading rows, in the same motion
  // (CLOSE_AT, as for one row): each by the height of the leaving rows above
  // it, less what the list's end will pull the scroll back (endPull).
  // `shift` holds each row's offset to glide to.
  const heights = new Map<HTMLElement, number>();
  const topOf = new Map<HTMLElement, number>();
  const shift = new Map<HTMLElement, number>();
  let end = 0;
  const others = () =>
    [...(tbody?.children ?? [])].filter(
      (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && !rows.includes(r) && !!r.offsetParent,
    );
  const clear = () => {
    for (const r of shift.keys()) {
      r.removeAttribute(CLOSE_ATTR);
      r.style.removeProperty('transform');
    }
  };
  // Gmail took a leaving row out mid-glide: the rows below it went up by its
  // height in the layout (and all came down by what the scroll lost at the
  // list's end), so their offset gives that back, with no jump.
  const mo = new MutationObserver((recs) => {
    if (!shift.size) return;
    for (const rec of recs) {
      for (const n of rec.removedNodes) {
        const h = heights.get(n as HTMLElement);
        if (h === undefined) continue;
        heights.delete(n as HTMLElement);
        const top = topOf.get(n as HTMLElement) ?? 0;
        const sc = scrollNow();
        const pulled = Math.max(0, lastScroll - sc);
        lastScroll = sc;
        // All starts, one layout, all goals (see sendOn).
        const on = [...shift]
          .map(([r, to]) => ({ r, to, moved: ((topOf.get(r) ?? 0) > top ? -h : 0) + pulled }))
          .filter(({ moved }) => Math.abs(moved) >= 0.5)
          .map((m) => ({ ...m, now: m42(m.r) }));
        for (const { r, now, moved } of on) {
          r.removeAttribute(CLOSE_ATTR);
          r.style.setProperty('transform', `translateY(${now - moved}px)`);
        }
        void on[0]?.r.offsetWidth;
        for (const { r, to, moved } of on) {
          r.setAttribute(CLOSE_ATTR, '');
          r.style.setProperty('transform', `translateY(${to - moved}px)`);
          shift.set(r, to - moved);
        }
        end = Math.max(end, performance.now() + CLOSE);
      }
    }
  });
  if (tbody) mo.observe(tbody, { childList: true });
  const slide = () => {
    rows = rows.map(current);
    const live = rows.filter((r) => r.isConnected && pending.has(r));
    if (!live.length || reduced()) return;
    const tops = live.map((r) => {
      const b = r.getBoundingClientRect();
      const h = pitch(r);
      heights.set(r, h);
      topOf.set(r, b.top);
      return [b.top, h] as const;
    });
    const pull = endPull(live[0]!, tops.reduce((a, [, h]) => a + h, 0));
    lastScroll = scrollNow();
    // Every place read before any row is sent off: read in between, each row
    // cost a layout, and two ticked rows left ~0.2s late in a list of 65
    // (live 2026-12-22, QA Q156).
    const stay = others().map((r) => [r, r.getBoundingClientRect().top] as const);
    for (const [r, t] of stay) {
      topOf.set(r, t);
      const to = pull - tops.reduce((a, [lt, h]) => (lt < t ? a + h : a), 0);
      if (Math.abs(to) < 0.5) continue;
      shift.set(r, to);
      r.setAttribute(CLOSE_ATTR, LATE);
      r.style.setProperty('transform', `translateY(${to}px)`);
    }
    end = performance.now() + CLOSE_AT + CLOSE;
  };
  slide();
  setTimeout(moveOn, reduced() ? 0 : FADE);
  const close = () => {
    rows = rows.map(current);
    const live = rows.filter((r) => r.isConnected && pending.has(r));
    const wait = end - performance.now();
    if (wait > 0) return void setTimeout(close, wait);
    mo.disconnect();
    for (const r of live) r.style.setProperty('display', 'none');
    clear();
    shift.clear();
  };
  setTimeout(close, reduced() ? 0 : FADE);
  showIfKept(rows);
}

/**
 * A row back from Undo that Gmail put back in its list itself (it does at
 * times, live 12-17), or that never left (z before Gmail took it away): it
 * popped in. It comes back as it went, the reverse of the slide out, and
 * the rows below make room.
 *
 * Several rows back at once (ticked rows, e, z): a row under two of them
 * makes room for both. Each row back set its own row's worth over the last
 * one's, so the rows below jumped down the rest in one frame and glided only
 * the last row's height (live 2026-12-22, QA Q151). One glide by the sum, and
 * it adds to a glide already going (Gmail may put them back one by one).
 */
export function rowsBackIn(rows: HTMLElement[]) {
  rows = rows.filter((r) => r.isConnected);
  const row = rows.reduce<HTMLElement | null>((a, r) => (!a || r.getBoundingClientRect().top < a.getBoundingClientRect().top ? r : a), null);
  if (!row) return;
  // The browser keeps the rows in view where they were (scroll anchoring):
  // a row put back right above the first row in view went in above the view,
  // the cursor on a row nobody could see (no split, z after e on the top row
  // in view, live 2026-12-20, Q94). The list scrolls up to show it.
  const sc = listScroller();
  if (sc?.contains(row)) {
    const edge = listViewTop(sc), t = row.getBoundingClientRect().top;
    if (t < edge - 1) sc.scrollTop -= Math.ceil(edge - t);
  }
  if (reduced()) return;
  const ease = 'cubic-bezier(.2,0,0,1)';
  const back = rows.map((r) => r.getBoundingClientRect());
  // All reads first: the motions below move what is measured.
  const room = [...(row.parentElement?.children ?? [])]
    .filter((r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && !rows.includes(r))
    .map((r) => {
      const t = r.getBoundingClientRect().top;
      return [r, back.reduce((h, b) => (t > b.top ? h + Math.round(b.height) : h), 0)] as const;
    });
  for (const r of rows) {
    r.animate([{ opacity: 0, transform: 'translateX(32px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 60, easing: ease, fill: 'backwards' });
  }
  for (const [r, h] of room) {
    if (h) r.animate([{ transform: `translateY(${-h}px)` }, { transform: 'translateY(0)' }], { duration: CLOSE, easing: ease, composite: 'add' });
  }
  for (const r of rows) {
    quietBackTick(r);
    noteBackIn(rowIdOf(r));
  }
  dbg('row back in place, with the motion');
}

/*
 * Gmail puts the row back ticked, or ticks it a moment later, with its bulk
 * toolbar (live 2026-12-20, Q92): nobody ticked it. It looks unticked, the
 * toolbar plain, until Gmail unticks it or takes the row away (the list is
 * searched again under a copy, watch.ts, which then unticks it).
 */
function quietBackTick(row: HTMLElement) {
  const t0 = performance.now();
  let unlook: (() => void) | null = null;
  let uncover: (() => void) | null = null;
  const end = () => {
    mo.disconnect();
    clearTimeout(timer);
    // Two frames, so Gmail's own look (unticked, or the row gone) is painted first.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      unlook?.();
      uncover?.();
    }));
  };
  const check = () => {
    if (!row.isConnected) return end();
    if (isTicked(row)) {
      if (!unlook) {
        const plain = [...(row.parentElement?.children ?? [])].find((r) => r !== row && r.matches('tr.zA') && !isTicked(r))?.querySelector('[role="checkbox"]');
        unlook = lookUnticked(row, plain);
        uncover = coverToolbarPlain();
      }
    } else if (unlook || performance.now() - t0 > 600) end();
  };
  const mo = new MutationObserver(check);
  mo.observe(row.parentElement ?? row, { attributes: true, subtree: true, childList: true, attributeFilter: ['class', 'aria-checked'] });
  const timer = setTimeout(end, 4000);
  check();
}


/**
 * After z: Gmail may put the conversation back in its list by itself. Catch
 * the row as it is inserted, before it is painted, so it never pops in.
 */
let stopWatch: (() => void) | null = null;
/** The list is searched again under a snapshot that shows the return: no second motion on Gmail's rows. */
export function stopBackInWatch() {
  stopWatch?.();
}
export function backInWhenGmailAdds(ids: string[], ms = 2500) {
  stopBackInWatch();
  const want = new Set(ids);
  if (!want.size) return;
  const mo = new MutationObserver((recs) => {
    const back: HTMLElement[] = [];
    for (const rec of recs) {
      for (const n of rec.addedNodes) {
        if (!(n instanceof HTMLElement) || n.closest('#gb-snap')) continue;
        const rows = n.matches('tr.zA') ? [n] : [...n.querySelectorAll<HTMLElement>('tr.zA')];
        for (const r of rows) {
          const id = rowIdOf(r);
          if (!id || !want.has(id)) continue;
          want.delete(id);
          back.push(r);
        }
      }
    }
    rowsBackIn(back);
    if (!want.size) mo.disconnect();
  });
  const main = document.querySelector('div[role="main"]');
  if (!main) return;
  mo.observe(main, { childList: true, subtree: true });
  /*
   * Another list opens: its rows come under a copy that has the conversation
   * already, no return to show. z after e on a bundle's last email went back
   * to that bundle; the email came in, was gone for 80ms when Gmail's list
   * took over, and came in again (2026-12-22, Q194).
   */
  const stop = () => stopWatch?.();
  addEventListener('hashchange', stop);
  const t = setTimeout(stop, ms);
  stopWatch = () => {
    mo.disconnect();
    removeEventListener('hashchange', stop);
    clearTimeout(t);
    stopWatch = null;
  };
}
