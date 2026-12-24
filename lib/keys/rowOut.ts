/*
 * e and # on one row, as one motion rather than select-then-act. Gmail's e needs the row
 * ticked, and Gmail keeps it ticked and blue for ~0.7s before it drops it.
 * So the row slides out at once, its tick and selection never show, the
 * rows below close up, and Gmail's own removal happens out of sight.
 */
import { dbg } from '../debug';
import { onPage } from './typing';
import { sendPageKey } from '../probe/observe';
import { coverToolbar, coverToolbarPlain, listScroller, listViewTop, noteBackIn } from '../gmail-dom/snapshot';
import { listHash } from '../gmail-dom/hash';
import { stillOnList } from '../gmail-dom/nav';
import { noteRowsOut } from '../gmail-dom/reader';
import { noteUndoRows, undoOfferedFor, undoRows } from '../gmail-dom/undoOffer';
import { keepThemeVars } from '../gmail-dom/themeVars';
import { isTicked, lookUnticked } from '../gmail-dom/quietTick';
import { pressBox, stepCursor } from '../gmail-dom/cursor';
import { painted } from './afterPaint';
import { afterGlide, glideAfter, glideOn, laidOut, redrawn } from '../gmail-dom/rowGlide';

// Attributes, not classes: Gmail rewrites a row's className when it ticks it.
const OUT = 'data-gb-out';
/*
 * OUT's value for a row that leaves ahead of Gmail: e again while Gmail's cursor
 * is still on the row before it. It waited for the cursor (0.2-0.3s live) and
 * then left, so two quick e were two moves with a stop in between (live
 * 2026-12-23, Q291). It leaves at once, and Gmail gets the keys once its cursor is on it.
 */
const AHEAD = 'next';
const GHOST = 'gb-row-ghost';
const STYLE_ID = 'gmail-bundles-rowout-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FADE = 170;
const LEAVE_FADE = { ms: 160, easing: 'ease' };
const LEAVE_SLIDE = { ms: 240, easing: 'cubic-bezier(.3,0,.8,.15)' };
const CLOSE = 200;
/*
 * The rows below start closing up while the row is still fading, so leaving
 * is one motion: fade, a still frame and then the close read as two steps
 * ("tick tick", Jay 2026-12-21). Only the look starts early; Gmail's cursor
 * still moves on once the row has faded (FADE).
 */
const CLOSE_AT = 50;
/*
 * The glide is set at once with a delay of its own, not from a timer: Gmail
 * is busy for ~0.1s right after e (live 2026-12-21, 1.0.366), so a 50ms timer
 * ran only once the fade was over and the rows still moved in two steps. The
 * browser runs both off the main thread, whatever Gmail does meanwhile.
 */

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const R = `div[role="main"]:not(#gb-snap) tr.zA[${OUT}]`;
  /*
   * The slide out is on `translate`, the glide up (rowGlide) on `transform`: a row can do
   * both. e on a row still gliding up for the row before it (e e, ~0.2s apart)
   * had the glide's transition only, so it vanished in one frame, and the end
   * of that glide moved it a row up (live 2026-12-22, QA Q148).
   */
  /*
   * No !important on the opacity: the browser runs such a fade on the page's
   * own thread. While Gmail had that to itself (~0.1s after e) the fade stood
   * still and the row slid out at full strength over the next one's text (QA
   * 2026-12-23, Q285). The id in the selector is weight enough.
   */
  const LEAVE = `opacity ${LEAVE_FADE.ms}ms ${LEAVE_FADE.easing}, translate ${LEAVE_SLIDE.ms}ms ${LEAVE_SLIDE.easing}`;
  st.textContent = `
${R} { opacity: 0; translate: 32px 0; pointer-events: none; transition: ${LEAVE} !important; }
${R}, ${R} > td, ${R}::after { background: transparent !important; box-shadow: none !important; }
${R} [role="checkbox"][aria-checked="true"] { visibility: hidden !important; }
div.${GHOST} { position: fixed; z-index: 5; pointer-events: none; overflow: hidden; }
div.${GHOST} table { width: 100%; border-collapse: collapse; table-layout: fixed; }
@media (prefers-reduced-motion: reduce) { ${R} { transition: none !important; translate: none; } }`;
  document.head.append(st);
}

const pending = new Set<HTMLElement>();
/** When each row was sent off. */
const outSince = new WeakMap<HTMLElement, number>();
function setOut(r: HTMLElement, how = '') {
  r.setAttribute(OUT, how);
  outSince.set(r, performance.now());
}
/** A leaving row drawn again goes on leaving: as a new element it was gone at once (Q289). */
function goOnLeaving(old: HTMLElement, row: HTMLElement) {
  row.setAttribute(OUT, old.getAttribute(OUT) ?? '');
  const since = outSince.get(old);
  if (since === undefined) return;
  outSince.set(row, since);
  leaveFrom(row, performance.now() - since);
}
/** The leaving motion, gone on with from t ms into it. */
function leaveFrom(el: HTMLElement, t: number) {
  if (reduced() || t >= LEAVE_SLIDE.ms) return;
  const on = (frames: Keyframe[], { ms, easing }: { ms: number; easing: string }) => {
    if (t < ms) el.animate(frames, { duration: ms, easing }).currentTime = t;
  };
  on([{ opacity: 1 }, { opacity: 0 }], LEAVE_FADE);
  on([{ translate: '0 0' }, { translate: '32px 0' }], LEAVE_SLIDE);
}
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
  // Never more than it is scrolled: a list longer than its box by less than a row, not scrolled at all, had
  // its upper rows come down and jump back (QA 2026-12-23, Q287).
  const left = Math.max(0, s.scrollHeight - s.clientHeight - h);
  return Math.max(0, Math.min(h, Math.round(s.scrollTop - left)));
}
const scrollNow = () => listScroller()?.scrollTop ?? 0;
const shownRows = (tbody: Element | null, but: HTMLElement[]) =>
  [...(tbody?.children ?? [])].filter(
    (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && !but.includes(r) && !!r.offsetParent,
  );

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
    // came up with that email hidden, one short (QA 2026-12-22, Q261). The same bundle
    // searched again meanwhile is no other list: its last row came back for ~0.2s (Q296).
    if (!stillOnList(carryList)) return;
    if (gone.size > 1) {
      const back = new Set(
        recs.flatMap((rec) => [...rec.addedNodes]).filter((n): n is HTMLElement => n instanceof HTMLElement && n.matches('tr.zA')).map(rowIdOf),
      );
      if (![...pending].some((p) => gone.has(p) && !back.has(rowIdOf(p)))) return;
    }
    const goneById = new Map([...gone].filter((r): r is HTMLElement => r instanceof HTMLElement && !r.isConnected).map((r) => [rowIdOf(r), r]));
    for (const rec of recs) {
      for (const n of rec.addedNodes) {
        if (!(n instanceof HTMLElement) || !n.matches('tr.zA') || pending.has(n)) continue;
        const id = rowIdOf(n);
        const was = id ? goneById.get(id) : undefined;
        if (!was || was === n) continue;
        redrawn([[was, n]]);
        if (!pending.has(was)) continue;
        const old = was;
        goOnLeaving(old, n);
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
/** Rows on their way out that Gmail has taken from its list already: our counts can still have them for ~0.1s. */
export const justLeft = () => [...pending].filter((r) => !current(r).isConnected).map(rowIdOf);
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
    if ((at && at !== from && (!isOut(at) || at.getAttribute(OUT) === AHEAD)) || performance.now() - t0 > 300) cursorLeaving.delete(mine);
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
function queueAct(row: HTMLElement, act: () => void, ticks: boolean, ready?: () => Promise<boolean>) {
  const others = () => [...pending].some((r) => r !== row && r !== current(row) && r.isConnected && tickedNow(r));
  queue = queue.then(async () => {
    // The row's leaving on screen first (Q276), and before the ticks are cleared too: a second
    // e ~0.7s after the first moved nothing for 0.5s with Gmail busy (QA 2026-12-23, Q286).
    if (ticks) await painted();
    if (ready && !(await ready())) return;
    // Nothing of ours to come (a label's row, Gmail at work already): clearing took that row's own tick, and the label went on nothing (Q236).
    if (ticks && others()) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await waitFor(() => !others(), 600);
    }
    act();
    // The next row's keys go once Gmail has ticked this one (or it is gone).
    if (ticks) await waitFor(() => tickedNow(current(row)) || !current(row).isConnected, 300);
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

/** Rows sent off ahead of Gmail (AHEAD) that it has not got the keys for, and how to bring each back. */
const ahead = new Map<HTMLElement, () => void>();
/** z before Gmail got the last such e: that row comes back, and Gmail is never asked. */
export function bringBackAhead(): boolean {
  const last = [...ahead.values()].pop();
  last?.();
  return !!last;
}

/**
 * Such rows Gmail has not finished with: a bundle clicked meanwhile shows at once, and Gmail goes
 * there after them. It went first, and the email was back the next time (QA 2026-12-23, Q292).
 */
const owedKeys = new Set<HTMLElement>();
export const rowsOwed = () => owedKeys.size > 0;
let owedDone: (() => void) | null = null;
export function onRowsOwedDone(fn: (() => void) | null) {
  owedDone = fn;
}

/**
 * moveCursor: true = Gmail's cursor is on the row and stays there until the row goes: we move it on once the row
 * has faded. 'gmail' = Gmail moves it on by itself (the open email taken out: it goes on to the next one): keys
 * wait for that as they do for ours, and we send it nothing. false = the cursor stays.
 */
export function rowOut(row: HTMLElement, act: () => void, ticks = true, moveCursor: boolean | 'gmail' = true, early: boolean | (() => boolean) = false) {
  installStyle();
  if (!early) {
    noteRowsOut([row]);
    noteUndoRows([row]);
  }
  // Read before anything changes: a read after a change lays the page out again (Q200).
  const r0 = row.getBoundingClientRect();
  // What the row takes in the list: its height and the spacing to the next row.
  const step0 = pitch(row);
  const scrollAt0 = scrollNow();
  setOut(row, early ? AHEAD : '');
  pending.add(row);
  const tbody = row.parentElement;
  const mine = {};
  if (early || (moveCursor && row.classList.contains('btb'))) {
    cursorLeaving.add(mine);
    // Never longer than Gmail takes to drop the row.
    setTimeout(() => cursorLeaving.delete(mine), early ? 3000 : 1500);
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
  let slid: { below: HTMLElement[]; above: HTMLElement[]; over: (then: () => void) => void; scroll: number } | null = null;
  const t0 = performance.now();
  // How far this move takes each row.
  let share: (readonly [HTMLElement, number])[] = [];
  const mo = new MutationObserver((recs) => {
    if (replaced.has(row)) row = current(row);
    if (finished || row.isConnected) return;
    if (!recs.some((r) => [...r.removedNodes].includes(row)) || !tbody) return;
    finished = true;
    mo.disconnect();
    pending.delete(row);
    // Gmail took the row out: its cursor went on with it.
    cursorLeaving.delete(mine);
    const ghost = document.createElement('div');
    ghost.className = GHOST;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = `left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px;opacity:0;translate:32px 0`;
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
    // Already gliding (CLOSE_AT): they go on as they were, on a path that starts
    // that much lower. The list's end may have pulled the scroll back (endPull):
    // every row came down by that.
    const pulled = Math.max(0, (slid?.scroll ?? scrollAt0) - scrollNow());
    if (slid) {
      const under = new Set(slid.below);
      laidOut(share.map(([r, due]) => [r, under.has(r) ? pulled - step0 : pulled, due] as const));
      slid = null;
    } else if (!reduced()) {
      const below = [...tbody.children].filter(
        (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && r.getBoundingClientRect().top >= r0.top + pulled - 1,
      );
      glideAfter(below.map((r) => [r, pulled - step0] as const), CLOSE);
    }
    // From where the row was in its own motion: it had nearly gone, and showed again, faint, for ~0.1s (QA 2026-12-23, Q324).
    leaveFrom(ghost, performance.now() - (outSince.get(row) ?? t0));
    setTimeout(() => ghost.remove(), LEAVE_SLIDE.ms);
  });
  if (tbody) mo.observe(tbody, { childList: true });
  let acted = false;
  const sent = row;
  const ready = async () => {
    // (early as a function: true once Gmail is done with what comes before it.)
    const held = typeof early === 'function' ? early : null;
    if (held) await waitFor(() => finished || held(), 6000);
    const there = () => current(sent).classList.contains('btb');
    await waitFor(() => finished || there() || !current(sent).isConnected, 1500);
    if (finished || !ahead.has(sent)) return false;
    // Its cursor never came: another row must not go for this one.
    if (!there()) {
      dbg('row out: Gmail’s cursor did not come, the row is back');
      ahead.get(sent)!();
      return false;
    }
    ahead.delete(sent);
    row = current(sent);
    row.setAttribute(OUT, '');
    noteRowsOut([row]);
    noteUndoRows([row]);
    row.focus({ preventScroll: true });
    return true;
  };
  queueAct(row, () => {
    acted = true;
    act();
  }, ticks, early ? ready : undefined);
  if (early) {
    owedKeys.add(sent);
    void queue.then(() => {
      owedKeys.delete(sent);
      if (!owedKeys.size) owedDone?.();
    });
  }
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
    share = [...below.map((r) => [r, pull - h] as const), ...above.map((r) => [r, pull] as const)];
    glideOn(share, CLOSE, CLOSE_AT);
    slid = { below, above, over: afterGlide(CLOSE_AT + CLOSE), scroll };
  };
  // (Gmail gets the keys that tick the row in a later turn: queueAct.)
  slide(() => {
    if (ticks) holdToolbar(row);
  });
  if (early) {
    ahead.set(sent, () => {
      ahead.delete(sent);
      finished = true;
      mo.disconnect();
      cursorLeaving.delete(mine);
      row = current(sent);
      pending.delete(row);
      row.removeAttribute(OUT);
      row.style.removeProperty('display');
      // The rows below give the place back in one glide.
      if (slid) glideOn(share.map(([r, by]) => [r, -by] as const), CLOSE);
      slid = null;
      if (!reduced()) row.animate([{ opacity: 0, translate: '32px 0' }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.2,0,0,1)' });
    });
  }
  const close = () => {
    // Brought back.
    if (early && finished && !acted) return;
    // Gmail's cursor moves on only once the row's own keys are sent.
    if (!acted) return void setTimeout(close, 20);
    row = current(row);
    if (finished || !row.isConnected) {
      finished = true;
      mo.disconnect();
      cursorLeaving.delete(mine);
      if (slid) laidOut(share);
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
    const inList = onPage(a) || a === row || !!a?.closest('div[role="main"]');
    if (moveCursor && row.classList.contains('btb') && inList) {
      // (The open email: Gmail's own step is on its way, 140-200ms after it got the key. A j of ours on top of
      // it went one email too far, live 2026-12-24.)
      if (moveCursor !== 'gmail') stepCursor(below.length ? 1 : -1, 'active');
      // Gmail takes that j a moment later (15-40ms): a key in between found no
      // cursor and made one of its own, two rows on (e e e archived the 1st
      // and 3rd, live 2026-12-22, QA Q146). Keys wait until it lands.
      untilCursorLands(row, mine);
    } else cursorLeaving.delete(mine);
    const pull = slid ? 0 : endPull(row, h);
    const above = slid?.above ?? (pull ? shownRows(tbody, [row, ...below]) : []);
    // In the same frame: the row goes and the browser pulls the scroll back as the rows lose their offsets.
    const done = () => {
      laidOut(share);
      if (row.isConnected) row.style.setProperty('display', 'none');
    };
    if (reduced() || (!below.length && !above.length)) return done();
    if (slid) return slid.over(done);
    share = [...below.map((r) => [r, pull - h] as const), ...above.map((r) => [r, pull] as const)];
    glideOn(share, CLOSE);
    afterGlide(CLOSE)(done);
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
/**
 * keepCursor: leave Gmail's cursor where it is (with an email open, j there opens the next one).
 * 'gmail', for one row: Gmail moves it on by itself, see rowOut.
 */
export function rowsOut(rows: HTMLElement[], keepCursor: boolean | 'gmail' = false) {
  rows = rows.filter((r) => r.isConnected && !isOut(r));
  const one = rows.length === 1 ? rows[0] : undefined;
  if (one) return rowOut(one, () => {}, false, keepCursor === 'gmail' ? 'gmail' : !keepCursor);
  if (!rows.length) return;
  installStyle();
  noteRowsOut(rows);
  noteUndoRows(rows);
  let lastScroll = scrollNow();
  for (const r of rows) {
    setOut(r);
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
    if (!cursorLeaving.has(mine) || !at || (a && !onPage(a) && !a.closest('div[role="main"]'))) return void cursorLeaving.delete(mine);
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
  let over = (then: () => void) => then();
  const others = () =>
    [...(tbody?.children ?? [])].filter(
      (r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA') && !rows.includes(r) && !!r.offsetParent,
    );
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
        // Drawn again, not gone: still in the layout.
        const again = replaced.get(n as HTMLElement);
        if (again) {
          heights.set(again, h);
          topOf.set(again, top);
          continue;
        }
        const sc = scrollNow();
        const pulled = Math.max(0, lastScroll - sc);
        lastScroll = sc;
        const moved = [...shift.keys()].map((r) => [r, ((topOf.get(r) ?? 0) > top ? -h : 0) + pulled] as const);
        laidOut(moved);
        for (const [r, by] of moved) shift.set(r, shift.get(r)! - by);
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
    }
    glideOn(shift, CLOSE, CLOSE_AT);
    over = afterGlide(CLOSE_AT + CLOSE);
  };
  slide();
  setTimeout(moveOn, reduced() ? 0 : FADE);
  over(() => {
    rows = rows.map(current);
    const live = rows.filter((r) => r.isConnected && pending.has(r));
    mo.disconnect();
    for (const r of live) r.style.setProperty('display', 'none');
    laidOut(shift);
    shift.clear();
  });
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
    r.animate([{ opacity: 0, translate: '32px 0' }, { opacity: 1, translate: '0 0' }], { duration: 240, delay: 60, easing: ease, fill: 'backwards' });
  }
  glideAfter(room, CLOSE);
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
