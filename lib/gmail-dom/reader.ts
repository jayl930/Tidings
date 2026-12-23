/**
 * The open email, in either layout. Verified on real Gmail 2026-12-06:
 * - Right split: a flex row `.Nr` holds [list `.Nu.tf`][divider `.Nt`][pane `.Nu.S3`].
 *   The pane shows "No conversations selected" when nothing is open, and
 *   Gmail's `u` empties it. The hash does not change when an email opens.
 * - No split: the email replaces the list inside [role=main]; `u` goes back.
 * An open email has a visible subject heading `h2.hP`.
 */
import { dbg } from '../debug';
import { onPage } from '../keys/typing';
import { noSideScrollOpening } from './sideBars';
import { PANE_DEFER_CLASS, SEL, isVisible, visibleRows } from './selectors';
import { nudgeGmailLayout } from './layout';

export const SPLIT_PANE = 'div.Nu.S3';
const SUBJECT = 'h2.hP';

export function splitPane(): HTMLElement | null {
  const p = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  return p && isVisible(p) ? p : null;
}

/**
 * The split pane holding an email, even before Gmail has sized it (in the
 * frame it shows, its width can still be 0, so splitPane() says none).
 */
export function emailPane(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`)].find((p) => !!p.querySelector(SUBJECT)) ?? null;
}

/**
 * The split pane on screen that holds an email. Gmail keeps the split rows
 * of views it drew before, hidden, emails and all: emailPane() can find one
 * of those (live 12-17: the undo pane copy and cursor took a hidden pane).
 */
export function shownEmailPane(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`)].find((p) => isVisible(p) && !!p.querySelector(SUBJECT)) ?? null;
}

/** The visible subject heading of the open email, if any. */
function subject(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(`div[role="main"] ${SUBJECT}`)].find(isVisible) ?? null;
}

export function emailOpen(): boolean {
  return !!subject();
}

/**
 * An email is in the split pane, even while the pane is still hidden by our
 * empty-pane style (its heading has no size then, so emailOpen() says no).
 * Read as closed, the pane was shown in one frame and the panel folded to
 * its rail in a later one, after Gmail's 140ms frame: the list jumped twice
 * (QA 2026-12-14).
 */
export function paneHoldsEmail(): boolean {
  const pane = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  return !!pane?.parentElement?.classList.contains(PANE_EMPTY_CLASS) && !!pane.querySelector(SUBJECT);
}

/** The element that holds the open email (the split pane, or the main area in full view). */
export function readerRoot(): HTMLElement | null {
  const s = subject();
  if (!s) return null;
  return (s.closest(SPLIT_PANE) as HTMLElement | null) ?? (s.closest('div[role="main"]') as HTMLElement | null);
}

/*
 * Hide the split pane while it is empty, so the list gets the full width
 * (like closing a reader pane). Gmail's own split stays on.
 */
const STYLE_ID = 'gmail-bundles-page-style';
export const PANE_EMPTY_CLASS = 'gb-pane-empty';
/** On a split row we have read whose pane stays on screen (an email, or one on its way). */
const PANE_KEEP_CLASS = 'gb-pane-keep';
/** On the body while empty panes are hidden (the setting). */
const HIDE_EMPTY_CLASS = 'gb-hide-empty-pane';

export function installPageStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  /*
   * The second rule covers a split row we haven't read yet: Gmail draws a new
   * one when it switches lists, and our read comes a frame later. Its empty
   * pane ("No conversations selected") showed for that frame on about half
   * of the bundle switches (QA 2026-12-17, D2). A row we have read carries
   * one of our two classes, so Gmail emptying a pane on its way to the next
   * email is left to holdReader.
   */
  const fresh = `body.${HIDE_EMPTY_CLASS} div[role="main"] .Nr:not(.${PANE_EMPTY_CLASS}):not(.${PANE_KEEP_CLASS}):not(:has(> ${SPLIT_PANE} ${SUBJECT}))`;
  st.textContent = `.${PANE_EMPTY_CLASS} > .Nt, .${PANE_EMPTY_CLASS} > ${SPLIT_PANE}, ${fresh} > .Nt, ${fresh} > ${SPLIT_PANE} { display: none !important; }
.${PANE_DEFER_CLASS} > ${SPLIT_PANE} > * { content-visibility: hidden !important; }`;
  document.head.append(st);
}

/** Toggle the empty-pane class on Gmail's split rows. Returns whether the pane is hidden. */
export function syncEmptyPane(enabled: boolean, hold = false, quiet = false): boolean {
  document.body.classList.toggle(HIDE_EMPTY_CLASS, enabled);
  // Every split row Gmail keeps (one per view it has drawn): the first one
  // in the page can be a view that is not on screen.
  const panes = [...document.querySelectorAll<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`)];
  let changed = false;
  let hidden: boolean | null = null;
  for (const pane of panes) {
    const row = pane.parentElement;
    if (!row) continue;
    // quiet: an email Gmail re-opened by itself (R1) counts as no email.
    const empty = enabled && !hold && (quiet || !pane.querySelector(SUBJECT));
    if (row.classList.contains(PANE_EMPTY_CLASS) !== empty) {
      row.classList.toggle(PANE_EMPTY_CLASS, empty);
      changed = true;
    }
    row.classList.toggle(PANE_KEEP_CLASS, !empty);
    // An email that came in since the last read (the pane may have stayed up, held for it).
    const email = pane.querySelector(SUBJECT);
    if (email && !empty && shownEmail.get(row) !== email) deferPane(row);
    if (email) shownEmail.set(row, email);
    else shownEmail.delete(row);
    if (hidden === null || isVisible(row)) hidden = empty;
  }
  if (changed) nudgeGmailLayout();
  return hidden ?? false;
}

let deferred: HTMLElement[] = [];
const shownEmail = new WeakMap<HTMLElement, Element>();
/**
 * An email just shown in a split pane is laid out at the end of the read
 * that showed it (PANE_DEFER_CLASS on its row), not before. That read moves
 * the panel to its rail, which widens the pane; any layout before that
 * (our own reads of the page) laid the whole email out at the old width, and
 * then again at the new one: twice Gmail's own cost of showing it, ~20-35ms
 * in a long email (QA 2026-12-17, item 8). The pane itself keeps its size.
 */
function deferPane(row: HTMLElement) {
  row.classList.add(PANE_DEFER_CLASS);
  // The read's own work (the panel's fold included) runs before this; the measures and Gmail's resize after.
  if (!deferred.length) queueMicrotask(releasePanes);
  deferred.push(row);
}

/** The email in a pane just shown is laid out from now on. */
function releasePanes() {
  for (const row of deferred) row.classList.remove(PANE_DEFER_CLASS);
  deferred = [];
}

/**
 * An email in the split pane, but the pane has no height: a white pane.
 * On ← our style hides the empty pane and Gmail, sizing it hidden, writes
 * height 0. On the next open Gmail's resize handler sizes the list column but
 * leaves the pane at 0 (live 2026-12-16, every ← then →, and after fast ↓).
 * Gmail gives both columns the same height: give the pane the list's.
 */
export function healPaneHeight(): boolean {
  const pane = document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
  const row = pane?.parentElement;
  if (!pane || !row || row.classList.contains(PANE_EMPTY_CLASS) || !pane.querySelector(SUBJECT)) return false;
  // Gmail's own 0px, read off the style: asking the page restyled all of it in the open's read.
  const sh = pane.style.height;
  if (sh !== '0px' && sh !== '0') return false;
  const list = [...row.children].find((c): c is HTMLElement => c instanceof HTMLElement && c !== pane && c.matches('.Nu'));
  const h = list?.style.height;
  if (!h || parseFloat(h) <= 0) return false;
  pane.style.height = h;
  dbg('pane had no height: set to the list column', h);
  return true;
}

/*
 * Switching emails in the right split: Gmail empties the pane for a moment
 * (longer when it has to fetch the email, so mostly for unread mail) before
 * the next one shows. Read literally, that is "reader closed": the pane got
 * hidden, the list went full width and the panel came out of its rail, then
 * all of it went back a moment later, which looked like a blink
 * (seen 2026-12-07: 70ms gap). So an email that was showing counts as still
 * open for a short grace, and for longer right after a row was picked.
 */
const CLOSE_GRACE = 150;
const PICK_GRACE = 1500;
let emptySince: number | null = null;
let pickAt = -Infinity;
let closeAt = -Infinity;
let holdTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * The email is being closed on purpose (←, Esc, u): when the pane empties,
 * no other email is coming, so the layout goes back in that same frame.
 * Held for the grace, the pane stood blank for ~210ms and then everything
 * snapped back at once (QA 2026-12-14).
 */
export function noteClose() {
  closeAt = performance.now();
  pickAt = -Infinity;
}

/*
 * Rows we took out of the list (archived, deleted, moved, snoozed) while
 * their email was not the one open. Gmail can show such an email again by
 * itself once it has dropped the row: hover Archive on the last closed
 * email, then on the row below, and 2.6s later Gmail opened the first one,
 * with no tick ever seen (live 2026-12-18, Q43). An email that left the
 * list never comes back into the pane unasked; only Undo brings it back.
 */
const OUT_WINDOW = 6000;
const outIds = new Map<string, number>();
/** The same, the open email's own row too (e while reading). */
const leftIds = new Map<string, number>();
let pickedId: string | null = null;

function paneThreadId(): string | null {
  return emailPane()?.querySelector(SUBJECT)?.getAttribute('data-thread-perm-id') ?? null;
}
const rowThreadId = (row: Element | null | undefined): string | null => row?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')?.replace(/^#/, '') ?? null;

/** Rows on their way out of the list: their emails must not open by themselves. */
export function noteRowsOut(rows: Element[]) {
  const open = paneThreadId();
  const now = performance.now();
  for (const r of rows) {
    const id = rowThreadId(r);
    if (id) leftIds.set(id, now);
    if (id && id !== open) outIds.set(id, now);
  }
}

/** Its row slid out here in the last `ms`, and nothing was undone since. */
export const wentOut = (id: string, ms: number) => performance.now() - (leftIds.get(id.replace(/^#/, '')) ?? -Infinity) < ms;
/** Some row slid out here since the last Undo. */
export const outSinceUndo = () => [...outIds.values()].some((t) => performance.now() - t < 10_000);

/** Undo (z or the toast's Undo): what went out may come back, and may open. */
export function noteUndo() {
  outIds.clear();
  leftIds.clear();
}

/** A row was clicked or opened with a key: an email is on its way. */
export function notePick(row?: Element | null) {
  pickedId = rowThreadId(row);
  pickAt = performance.now();
  if (row && !emailOpen() && document.querySelector(SPLIT_PANE)) noSideScrollOpening(row.closest<HTMLElement>('div[role="main"]'));
  if (guardAt !== -Infinity) setGuard(false);
  // The email the user picked may take a while to come (Reply from the
  // right-click menu): with rows ticked, it is not Gmail's re-open (Q29).
  tickedWhileEmpty = false;
}

/** ← or Esc before the email picked is there: it need not open, closed unseen when it comes. */
export function dropPick(row: Element | null) {
  const id = rowThreadId(row);
  if (id) outIds.set(id, performance.now());
  noteClose();
}

/**
 * Whether the reader should count as open. `raw` is what the page shows now,
 * `wasOpen` what we showed last. Calls `wake` when a hold runs out.
 */
/*
 * Undo while reading: Gmail searches the list again, empties the pane and
 * rebuilds the split (~1.5s), then the email that came back opens. The
 * reader stays as it is all that time (QA 2026-12-17, E1: the split closed
 * and opened again).
 */
let holdTill = -Infinity;
export function holdReaderFor(ms: number) {
  holdTill = performance.now() + ms;
}
export function releaseReaderHold() {
  holdTill = -Infinity;
}
export const readerHeldLong = () => performance.now() < holdTill;

export function holdReader(raw: boolean, wasOpen: boolean, wake: () => void): { open: boolean; held: boolean } {
  const now = performance.now();
  clearTimeout(holdTimer);
  if (raw) {
    emptySince = null;
    return { open: true, held: false };
  }
  if (wasOpen && now < holdTill) {
    holdTimer = setTimeout(wake, holdTill - now + 30);
    return { open: true, held: true };
  }
  if (!wasOpen || !splitPane()) {
    emptySince = null;
    return { open: false, held: false };
  }
  // Closed on purpose, and no email picked since.
  if (closeAt > pickAt && now - closeAt < 1500) {
    emptySince = null;
    return { open: false, held: false };
  }
  emptySince ??= now;
  const until = Math.max(emptySince + CLOSE_GRACE, pickAt + PICK_GRACE);
  if (now >= until) {
    emptySince = null;
    return { open: false, held: false };
  }
  holdTimer = setTimeout(wake, until - now + 30);
  return { open: true, held: true };
}

/**
 * Gmail's "Mark as unread" for the open email: the toolbar's button (act 2)
 * or the envelope on its row. Gmail closes the email with it, no other one
 * is coming (live 2026-12-22, Q166).
 */
function marksOpenUnread(t: Element): boolean {
  if (t.closest('div[act="2"]')) return true;
  const row = t.closest('li.bqX.SHFPQe')?.closest('tr.zA');
  const id = rowThreadId(row);
  return !!id && id === paneThreadId();
}

/** Track row picks (mouse, or Enter/o on Gmail's list). Returns a remover. */
export function watchPicks(): () => void {
  const onDown = (e: MouseEvent) => {
    // Not a tick (ours, sent while the label picker works, or the user's): that opens nothing.
    const t = e.target as Element | null;
    // Not Gmail's hover buttons on a row (Archive, Delete...) either: they open nothing.
    if (e.isTrusted && e.button === 0 && t?.closest?.('div[role="main"] tr.zA') && !t.closest('[role="checkbox"], li.bqX')) {
      press = { x: e.clientX, y: e.clientY, at: pickAt, id: pickedId };
      notePick(t.closest('tr.zA'));
    } else press = null;
    if (e.isTrusted && e.button === 0 && t && marksOpenUnread(t)) noteClose();
    // Gmail's Undo in its toast.
    if (e.isTrusted && t?.closest?.('#link_undo, [id^="link_undo"]')) noteUndo();
  };
  // A press on a row that moves on is Gmail's drag of that row, not a pick:
  // Gmail ticks the row as the drag starts and brings the last closed email
  // back, then again on the drop, and that one must be closed like any other
  // re-open (live 2026-12-19).
  let press: { x: number; y: number; at: number; id: string | null } | null = null;
  const onMove = (e: MouseEvent) => {
    if (!press) return;
    if (!(e.buttons & 1)) return void (press = null);
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    pickAt = press.at;
    pickedId = press.id;
    press = null;
    dbg('a row dragged: not a pick');
  };
  const onUp = () => {
    press = null;
  };
  const onKey = (e: KeyboardEvent) => {
    // Closing or archiving on purpose: no reason to wait for another email.
    // (The person's own key: the e we send Gmail comes after the next email was noted, and took that back, Q276.)
    if (e.isTrusted && ['Escape', 'ArrowLeft', 'u', 'e', 'E', '#', 'd', 'D'].includes(e.key)) pickAt = -Infinity;
    // Gmail's own u (shortcuts on, focus on Gmail): closes the email. Shift+U
    // (mark unread) closes it too: the pane stood blank ~260ms (live 2026-12-22, Q166).
    if ((e.key === 'u' || e.key === 'U') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"], [role="textbox"]')) noteClose();
    if ((e.key === 'Enter' || e.key === 'o' || e.key === 'ArrowRight') && (document.activeElement as Element | null)?.closest?.('tr.zA')) notePick((document.activeElement as Element).closest('tr.zA'));
    if (e.key === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) noteUndo();
  };
  window.addEventListener('mousedown', onDown, true);
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('mouseup', onUp, true);
  window.addEventListener('keydown', onKey, true);
  // Every tick, the moment it happens: a tick that Gmail clears within a
  // frame (x then e) can fall between two reads of the page (CI, 2026-12-15).
  const ticks = new MutationObserver((recs) => {
    for (const r of recs) {
      const t = r.target as Element;
      if (t.getAttribute('aria-checked') === 'true' && t.closest('div[role="main"] tr.zA') && !t.closest('#gb-snap')) return watchSelection(true);
    }
  });
  ticks.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-checked'] });
  return () => {
    ticks.disconnect();
    window.removeEventListener('mousedown', onDown, true);
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('mouseup', onUp, true);
    window.removeEventListener('keydown', onKey, true);
  };
}

/*
 * Gmail's right split re-opens a mail by itself (QA 2026-12-14, R1: 5 of 5,
 * plain Gmail too): once an email was opened and closed, the moment the
 * list's selection goes from ticked to none, Gmail shows that email in the
 * pane again, 0.1-0.9s later. Our e on a row, d, the label picker and
 * bundle archive all tick rows out of sight, so to the user a mail opened
 * on its own (and was marked read), and the panel folded to its rail.
 *
 * So: when the selection empties while the pane is empty, an email that
 * shows in the pane in the next moment without the user picking one is
 * not shown at all (the pane stays hidden) and is closed again with u.
 */
const REOPEN_WINDOW = 1500;
const GUARD_CLASS = 'gb-reopen-guard';
const GUARD_STYLE_ID = 'gmail-bundles-reopen-style';
let sawTick = false;
let tickedWhileEmpty = false;
let guardAt = -Infinity;
let guardTimer: ReturnType<typeof setTimeout> | undefined;
let suppressedAt = -Infinity;
let closeTries = 0;

function paneEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>(`div[role="main"] ${SPLIT_PANE}`);
}

function setGuard(on: boolean) {
  clearTimeout(guardTimer);
  if (on) {
    if (!document.getElementById(GUARD_STYLE_ID)) {
      const st = document.createElement('style');
      st.id = GUARD_STYLE_ID;
      // Also when the empty pane is left on screen (option off): the email never shows.
      st.textContent = `body.${GUARD_CLASS} div[role="main"] ${SPLIT_PANE}:has(${SUBJECT}) { visibility: hidden !important; }`;
      document.head.append(st);
    }
    guardAt = performance.now();
    document.body.classList.add(GUARD_CLASS);
    guardTimer = setTimeout(() => setGuard(false), REOPEN_WINDOW);
  } else {
    guardAt = -Infinity;
    document.body.classList.remove(GUARD_CLASS);
  }
}

/**
 * Called on every read of the page: notes when Gmail's selection empties
 * while the split pane holds no email.
 */
export function watchSelection(ticked: boolean) {
  const pane = paneEl();
  const holds = !!pane?.querySelector(SUBJECT);
  if (ticked) {
    if (!sawTick) tickedWhileEmpty = !!pane && !holds;
    else if (holds && tickedWhileEmpty && pickAt < performance.now() - 50) {
      // Gmail brought the last email back with rows still ticked: a
      // right-click on a row ticks it and does that at once (live
      // 2026-12-18, Q29). Not shown, and closed again, as on an untick.
      if (guardAt === -Infinity) closeTries = 0;
      setGuard(true);
    } else if (holds) tickedWhileEmpty = false;
    sawTick = true;
    return;
  }
  if (!sawTick) return;
  sawTick = false;
  dbg('selection emptied; pane was empty:', tickedWhileEmpty, 'email in it now:', holds);
  // An email in the pane already, read in the same frame: that is Gmail's re-open.
  if (tickedWhileEmpty && pane && pickAt < performance.now() - 50) {
    closeTries = 0;
    setGuard(true);
  }
}

/** An email showed in the split pane that nobody asked for (see above). */
export function unwantedReopen(): boolean {
  if (outReopen()) return true;
  if (guardAt === -Infinity || pickAt > guardAt) return false;
  return !!emailPane();
}

/** The email in the pane is one whose row we took out, and nobody picked it since. */
function outReopen(): boolean {
  if (!outIds.size) return false;
  const id = paneThreadId();
  const at = id ? outIds.get(id) : undefined;
  if (at === undefined) return false;
  if (performance.now() - at > OUT_WINDOW || (pickedId === id && pickAt > at)) {
    outIds.delete(id!);
    return false;
  }
  if (guardAt === -Infinity) closeTries = 0;
  return true;
}

/** Close the email Gmail re-opened, out of sight. Returns true while it is on its way out. */
export function closeReopened(send: () => void): boolean {
  const now = performance.now();
  if (now - suppressedAt > 400) {
    // Gmail didn't take u three times: leave the email to the user.
    if (++closeTries > 3) {
      setGuard(false);
      return false;
    }
    suppressedAt = now;
    dbg('Gmail re-opened an email by itself: closing it unseen');
    noteClose();
    send();
    // Keep it hidden until Gmail has emptied the pane.
    setGuard(true);
    // Gmail may have moved focus into the email: back to its cursor row, so the next key is the list's.
    setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      if (a && !onPage(a) && !a.closest(SPLIT_PANE)) return;
      const row = visibleRows().find((r) => r.matches(SEL.cursorRow.join(',')));
      row?.focus({ preventScroll: true });
    }, 120);
  }
  return true;
}
