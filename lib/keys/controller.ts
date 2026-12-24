/**
 * Arrow-key layer over Gmail's list and reader.
 *
 * Rules (see README):
 * - Listen after Gmail: window, bubble phase. If Gmail handled a key
 *   (defaultPrevented) or stopped it, we never see it or we leave it alone.
 * - Never act in text fields, compose, search, menus or dialogs.
 * - Never reorder Gmail's rows: we move Gmail's own cursor by sending it j/k.
 * - Keys we send are untrusted events, and we ignore untrusted events, so
 *   there is no loop.
 * The panel handles its own keys inside its shadow root.
 */
import { SEL, q, visibleRows } from '../gmail-dom/selectors';
import { keyOn } from './catalog';
import { dropPick, emailOpen, noteClose, notePick, readerRoot, splitPane, SPLIT_PANE, wentOut } from '../gmail-dom/reader';
import { archivingOpen, clickedOnItsWay, keepForUndo, noteArchiving } from '../gmail-dom/paneFreeze';
import { followNext, openEmailRow, pageEmail, stepEmail, stepEmailWith, stopStep, swapping } from '../gmail-dom/readMotion';
import { scrollers, sendPageKey } from '../probe/observe';
import { dbg } from '../debug';
import { labelRow, labelRowBusy, notePicks, onKeyForList, openLabelPicker, openLabelPickerAhead, pickedAhead, picker, pickBeingDone, pickTickIsOurs, pickerClosing, pickerDue, pickerNotDue, pickerShown, pickOnItsWay, type LabelPicks } from './labelPicker';
import { isGoKey } from './goPrefix';
import { isTypingTarget, onPage } from './typing';
import { afterReplySaved, trackReplyDrafts } from './replyDraft';
import { holdReaderFocus, installReaderHold } from './readerHold';
import { archiveBundle, backToCleared, bundleHere, cancelPreview, clearSending, noteUndoneNow, setUndoBusy, deleteBundle, endPreview, moveOnFrom, moveOnFromOpen, moveOnIfNoneLeft, moveOnOnceEmpty, noteListAction, previewClear, stayOnBundle, until, untickOnReturn } from './bundleArchive';
import { toggleViewAll } from './viewAll';
import { backInWhenGmailAdds, bringBackAhead, cursorMovingOn, isOut, onRowsOwedDone, restoreRows, rowOut, rowsOut, rowsOwed, ticksOffFirst } from './rowOut';
import { afterPaint } from './afterPaint';
import { archiveInPlace } from './archiveInPlace';
import { archiveAndGoBack } from './archiveBack';
import { HOME_KEY } from '../bundles/group';
import { emptyListShown, isInboxView, keyForHash, setBeforeLeave } from '../gmail-dom/watch';
import { pendingKey, setOwes } from '../gmail-dom/nav';
import { isInboxName } from '../gmail-dom/system';
import { inTrashOrSpam, listHash, viewHash } from '../gmail-dom/hash';
import { leaveSnapshot, leaveTicked, leftDone, leftOnSnapshot, moveSnapshotCursor, onSwap, pickOnSnapshot, returnToSnapshot, rowId, setBeforeSwap, snapshotCursor, snapshotTarget, snapshotUp } from '../gmail-dom/snapshot';
import { installCopyPick } from './copyPick';
import { addPick, replayPick, type Pick } from './inboxScan';
import { installStaleFocusGuard } from './staleFocus';
import { installJumpGlide } from './jumpGlide';
import { fillDone, fillLabel, fillingLabel, labelToastHidden, trackInput } from './relabel';
import { setOnMissed } from '../gmail-dom/watch';
import { bringBackAfterUndo, closeReturning, returningShown, droppedIds, labelUndoIds, noteLabelMenu, noteRowButton, readSoon, restoreDropped, settleUndo, showBackEarly, undoLabelChange, undoToast } from '../gmail-dom/watch';
import { UNDO_OFFER_MS, noteUndone, undoIsForLast, undoAskedAt, undoOnItsWay, undoRows } from '../gmail-dom/undoOffer';
import { cursorTo, pressBox, stepCursor, stepOffLeaving } from '../gmail-dom/cursor';
import { isTicked } from '../gmail-dom/quietTick';
import { homeActive, homeCursorToTop, homeStep } from '../home/view';
import { inboxRows, activeKey, bundles, expandPanel, focusPanel, heldView, keyLayerPaused, prefs, readerOpen, scanning, splitView, zone } from '../state';
import type { Bundle } from '../bundles/group';

/**
 * The scrollable area of the open email: the nearest scrolling ancestor of its
 * subject (full view: `.Tm.aeJ`, verified 2026-12-07). Found by overflow style,
 * not by content height, so it is found for short emails too.
 */
function readerScroller(): HTMLElement | null {
  const reader = readerRoot();
  if (!reader) return null;
  const start = (reader.querySelector<HTMLElement>('h2.hP') ?? q('messageBody', reader) ?? reader) as HTMLElement;
  for (let n: HTMLElement | null = start; n && n !== document.body; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
  }
  return scrollers().find((s) => s !== document.scrollingElement && s.contains(start)) ?? null;
}

function focusInReader(): boolean {
  const reader = readerRoot();
  const a = document.activeElement;
  return !!reader && !!a && a !== document.body && (reader.contains(a) || !!readerScroller()?.contains(a));
}

/** Close the open email the way Gmail does (u): back to the list, or empty the split pane. */
function closeEmail() {
  const open = readerRoot()?.querySelector('h2.hP')?.getAttribute('data-thread-perm-id') ?? null;
  // Q58: wait for Gmail to save a reply being typed, or its u opens an empty New Message window instead.
  afterReplySaved(closeNow, () => emailOpen() && (readerRoot()?.querySelector('h2.hP')?.getAttribute('data-thread-perm-id') ?? null) === open);
}

function closeNow() {
  noteClose();
  closeReturning();
  stopStep(); // no email is coming now: a ↓ right after goes to the list

  sendPageKey('u', 'KeyU', 85, false, 'body');
  zone.value = 'list';
  setTimeout(() => focusGmailList({ toTop: false }), 150);
}

/**
 * Back to the list from a full-view email by its address (the list's hash),
 * not Gmail's u: u takes Gmail's Undo toast away, so z after an e on the
 * open email did nothing (live 2026-12-17). Going back by the hash keeps it.
 */
function backToListKeepUndo() {
  const list = listHash();
  if (list === viewHash()) return closeEmail();
  noteClose();
  stopStep();
  location.hash = list;
  zone.value = 'list';
  setTimeout(() => focusGmailList({ toTop: false }), 150);
}

/** Put focus on Gmail's page (not an input) so Gmail's shortcuts apply. */
/** When focus last went to Gmail's list from the panel (a click or Enter on a bundle). */
let enteredAt = -Infinity;

export function focusGmailList({ toTop = true }: { toTop?: boolean } = {}) {
  enteredAt = performance.now();
  const a = document.activeElement as HTMLElement | null;
  if (a && a !== document.body) a.blur();
  zone.value = 'list';
  // Gmail keeps focus on its cursor row; put it back there so Gmail's own keys work.
  const focusRow = () => {
    const row = visibleRows().find((r) => r.matches(SEL.cursorRow.join(','))) ?? visibleRows()[0];
    row?.focus({ preventScroll: true });
    return !!row;
  };
  if (!focusRow()) setTimeout(focusRow, 400);
  // Home in sections: start on the first row shown, not Gmail's newest. Not
  // after closing an email: the cursor stays on that email, which may be
  // Gmail's first row (QA 2026-12-21: closing an Invites email jumped to Starred).
  if (toTop) homeCursorToTop();
}

/** Move focus into the open email so arrows scroll it. */
export function focusReader(): boolean {
  const s = readerScroller();
  if (!s) return false;
  if (!s.hasAttribute('tabindex')) s.setAttribute('tabindex', '-1');
  s.focus({ preventScroll: true });
  zone.value = 'reader';
  return document.activeElement === s;
}

/** Read live from the page: the readerOpen/splitView signals can lag a frame behind Gmail. */
function currentZone(): 'list' | 'reader' {
  if (!emailOpen()) return 'list';
  if (!splitPane() || !visibleRows().length) return 'reader';
  return focusInReader() ? 'reader' : 'list';
}

function afterOpen() {
  // Gmail opens the email a moment later; then move focus into it.
  holdReaderFocus(focusReader);
  let tries = 0;
  const tick = () => {
    if (emailOpen() && focusReader()) return;
    if (++tries < 20) setTimeout(tick, 100);
  };
  setTimeout(tick, 120);
}

const SCROLL_STEP = 96;

/*
 * Quick presses add up: a smooth scroll that is still running would be
 * restarted from where it is by a plain scrollBy, so a fast ↓↓↓ moved one
 * step. Keep the target and add each press to it.
 */
let scrollGoal: { el: HTMLElement; top: number; at: number } | null = null;
function scrollReader(s: HTMLElement, step: number, repeat: boolean) {
  const max = s.scrollHeight - s.clientHeight;
  const moving = scrollGoal && scrollGoal.el === s && performance.now() - scrollGoal.at < 450 && Math.abs(s.scrollTop - scrollGoal.top) > 1;
  const from = moving ? scrollGoal!.top : s.scrollTop;
  const top = Math.max(0, Math.min(max, from + step));
  scrollGoal = { el: s, top, at: performance.now() };
  s.scrollTo({ top, behavior: repeat ? 'auto' : 'smooth' });
}

/**
 * Archiving takes the row out of this list: the inbox, or a bundle (bundles
 * are in:inbox searches). Elsewhere (Home, a label, Sent, a search) Gmail
 * keeps the row and only its Inbox chip goes.
 */
function archiveRemovesRow(): boolean {
  const k = activeKey.peek();
  return isInboxView() || (!!k && k !== HOME_KEY);
}

/**
 * The row e, d and # act on: the focused row, or, when focus fell back to
 * the page (Gmail does that after it archives the focused row), the row
 * under Gmail's cursor. QA 2026-12-11: every second e did nothing.
 */
function targetRow(e: Event): HTMLElement | null {
  const t = e.composedPath()[0];
  const own = t instanceof Element ? (t.closest('tr.zA') as HTMLElement | null) : null;
  // The highlighted row (Gmail's cursor) is the one the user means, should
  // the focus still be on another: e right after ↓ took that one (Q230).
  if (own && !isOut(own) && (own.matches(SEL.cursorRow.join(',')) || !cursorRow())) return own;
  // Focus can stay on a row that slid out (Gmail takes it away ~0.7s later):
  // the row for a key is then the one Gmail's cursor is on.
  if (!own && !onPage(t)) return null;
  const row = ensureCursorRow();
  row?.focus({ preventScroll: true });
  return row;
}

/** The row Gmail's cursor is on (it keeps it when focus leaves the list). */
function cursorRow(): HTMLElement | null {
  return visibleRows().find((r) => r.matches(SEL.cursorRow.join(',')) && !isOut(r)) ?? null;
}

/**
 * Gmail's cursor row, made first when the list has none. Right after a
 * click into a bundle Gmail's list can come with no cursor: → l e d then
 * did nothing until ↓ (QA 2026-12-17, X1). Gmail's j makes a cursor on the
 * first row of such a list (Home: the first row shown).
 */
function ensureCursorRow(): HTMLElement | null {
  const had = cursorRow();
  if (had || !visibleRows().some((r) => !isOut(r))) return had;
  // The row under the cursor is leaving and the cursor moves on with it in
  // a moment: a j of ours as well took it two rows down (QA Q141).
  if (cursorMovingOn()) return null;
  dbg('no Gmail cursor: j makes one on the first row');
  if (homeActive()) homeCursorToTop();
  else sendPageKey('j', 'KeyJ', 74, false, 'body');
  return cursorRow();
}

/**
 * Open the email under Gmail's cursor (o). Entering a bundle by a click,
 * above all with an email open, can leave Gmail's new list with no cursor
 * row: o then does nothing, so → did nothing until ↓ (QA 2026-12-17, X1).
 * Gmail's j makes a cursor on the first row of a list that has none.
 */
function openCursorRow(target: 'active' | 'body') {
  ensureCursorRow();
  /*
   * The user's own pick, wherever the focus is. After an e on a row it is on
   * the page, not the row: → within 1.5s was taken for an email Gmail opens
   * by itself, and closed again unseen (QA 2026-12-22, Q217).
   */
  notePick(cursorRow());
  // (With a reading pane, hidden while empty. Without one the list goes: nothing to wait for.)
  if (document.querySelector(SPLIT_PANE)) openAsked = performance.now();
  sendPageKey('o', 'KeyO', 79, false, target);
  afterOpen();
}

/*
 * e, d or l pressed right after an e, while the row is still leaving with
 * Gmail's cursor on it (~0.17s): the key found no row (l opened nothing, QA
 * Q141, live 2026-12-21). Or right after j / k / ↓ / ↑, before Gmail has
 * moved its cursor (it does so 15-35ms later): the key took the row the
 * cursor had left while Gmail's own x and e went to the new one, so one row
 * faded out and another went (live 2026-12-21, QA Q142). The key waits for
 * the cursor to land and then acts there, as if pressed a moment later.
 * Keys pressed in that wait go after it, in order (moves too); any other
 * key drops them.
 */
/** on: the email seen under the cursor, for a key behind a label not yet with Gmail. */
type Waiting = { key: string; code: string; keyCode: number; on?: string | null };
const waiting: Waiting[] = [];
/*
 * The bundle they were pressed on. e waiting for the next email, another bundle clicked at once,
 * and it archived the first email there, one nobody had touched (QA 2026-12-23, Q311).
 */
let waitingOn: string | null = null;
const bundleOnScreen = () => heldView.peek()?.key ?? keyForHash();
function toWait(...keys: Waiting[]) {
  if (!waiting.length) waitingOn = bundleOnScreen();
  waiting.push(...keys);
}
const replays = new WeakSet<Event>();
let waitTimer = 0;
const ACTS = new Set(['e', 'd', 'l']);
/** Gmail's own tick and star: right after an e they went to the email on its way out (QA 2026-12-22, Q253). */
const MARKS = new Set(['x', 's']);
/** Right after an e they opened the row still leaving, and it was closed again (QA 2026-12-22, Q222). */
const OPENS = new Set(['ArrowRight', 'Enter', 'o']);
/**
 * Right after ↓ or e while reading, the pane empty between two emails: ← was
 * for the panel, and the next email opened all the same (QA 2026-12-22, Q221).
 */
const CLOSES = new Set(['ArrowLeft', 'Escape']);
const MOVES = new Set(['j', 'k', 'ArrowDown', 'ArrowUp']);

/** The last cursor move sent to Gmail, until its cursor has left that row. */
let moveSent: { at: number; from: HTMLElement | null } | null = null;
function noteCursorMove() {
  moveSent = { at: performance.now(), from: cursorRow() };
}
function gmailCursorPending(): boolean {
  if (!moveSent) return false;
  if (performance.now() - moveSent.at > 150 || cursorRow() !== moveSent.from) moveSent = null;
  return !!moveSent;
}
const cursorSettling = () => ((cursorMovingOn() || cursorLeft()) && !cursorRow()) || gmailCursorPending();
/**
 * The row under Gmail's cursor has just gone out, the cursor still on it. A
 * label taken off: Gmail takes ~0.15s for that, and the cursor goes on after it.
 * → in that time made a cursor of its own, a j, and opened the email after the
 * next one (live 2026-12-22, 6 of 6, Q264).
 */
function cursorLeft(): boolean {
  const rows = visibleRows();
  const r = rows.find((x) => x.matches(SEL.cursorRow.join(',')));
  return !!r && isOut(r) && wentOut(r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? '', 2500) && rows.some((x) => !isOut(x));
}

/*
 * Reading in the right split, ↓ or a click on a row and that email not in the pane yet (~50ms,
 * 0.3-0.7s when Gmail has to fetch it): e, d and l are for that one. With no
 * email open and no row ticked e did nothing, or it went for the email on its
 * way out (2026-12-22, Q212).
 */
const nextOnItsWay = () => (openOnItsWay() || ((swapping() || clickedOnItsWay() || archivingOpen()) && !!splitPane())) && !snapshotUp();
/**
 * → from the list, that email not in the pane yet: the same. An e then went for
 * the row, the email Gmail opened after it was closed unseen, and the pane was
 * empty instead of on the next one (QA 2026-12-22, Q263).
 */
let openAsked = -Infinity;
function openOnItsWay(): boolean {
  if (performance.now() - openAsked > 2500 || emailOpen()) openAsked = -Infinity;
  return openAsked > 0;
}

/**
 * e or d on one row. The last one left while others are still on their way out clears the
 * bundle too, and goes on to the next one: e e on a bundle of two stayed on Gmail's empty
 * list, nothing lit in the panel (QA 2026-12-23, Q296).
 */
function oneOut(row: HTMLElement, act: 'e' | 'd', early: boolean | (() => boolean) = false) {
  const leave = () => rowOut(row, () => {
    sendPageKey('x', 'KeyX', 88, false, 'active');
    if (act === 'e') sendPageKey('e', 'KeyE', 69, false, 'active');
    else sendPageKey('#', 'Digit3', 51, true, 'active');
  }, true, true, early);
  if (lastLeft(row)) moveOnOnceEmpty([row], leave);
  else {
    leave();
    moveOnIfNoneLeft();
  }
}
/** In a bundle, and no other row of it stays. */
const lastLeft = (row: Element) => prefs.peek().autoAdvance && !!bundleHere() && bundleHere()!.kind !== 'home' && !visibleRows().some((r) => r !== row && !isOut(r));

/**
 * e again while the row before it is still leaving with Gmail's cursor: the next
 * row is known, and it leaves at once (rowOut.ts, AHEAD). Not a held key.
 */
function archiveAhead(e: KeyboardEvent): boolean {
  // Its label still on its way to Gmail (Q325): the row leaves at once, and Gmail gets the e after the label.
  if (pickBeingDone() && !e.repeat && !waiting.length && !snapshotUp() && !emailOpen() && keyOn('archiveRow') && archiveRemovesRow()) {
    const on = cursorRow();
    // Rows the user ticked: all of those go, after the label (one of two did, QA 2026-12-23, Q327).
    if (!on || isOut(on) || !pickTickIsOurs()) return false;
    noteListAction();
    dbg('key e → its row leaves at once, Gmail gets the key after the label');
    oneOut(on, 'e', () => !pickerClosing());
    return true;
  }
  if (e.repeat || waiting.length || !cursorMovingOn() || !keyOn('archiveRow') || !archiveRemovesRow() || emailOpen()) return false;
  const rows = visibleRows();
  let i = rows.findIndex((r) => isOut(r) && r.matches(SEL.cursorRow.join(',')));
  if (i < 0) return false;
  const list = rows[i]!.parentElement;
  while (rows[i] && isOut(rows[i]!)) i++;
  const row = rows[i];
  if (!row || row.parentElement !== list) return false;
  noteListAction();
  dbg('key e → the next row leaves at once, Gmail gets the key when its cursor is there');
  oneOut(row, 'e', true);
  return true;
}

function keyWaitsForCursor(e: KeyboardEvent): boolean {
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !e.isTrusted) return false;
  const closes = CLOSES.has(e.key);
  if (closes && !nextOnItsWay()) return false;
  const opens = OPENS.has(e.key);
  // (Behind e waiting for that email it waits too: it dropped the e, Q311.)
  if (opens && !waiting.length && (emailOpen() || nextOnItsWay())) return false;
  const act = ACTS.has(e.key) || MARKS.has(e.key) || closes || opens;
  if (!act && !MOVES.has(e.key)) return false;
  // A move waits only behind keys already waiting, or a row leaving with the cursor:
  // held ↓ must not wait for each step.
  // And behind a label picked just before, not yet with Gmail (Q204).
  const pick = pickOnItsWay() || pickedAhead() || (act && pickBeingDone()) || (e.key === 'l' && labelRowBusy());
  // ↓ right after ↓ goes on at once; after e it waits, or Gmail archives the email it moves to.
  const next = act ? nextOnItsWay() : !!splitPane() && !snapshotUp() && (archivingOpen() || (waiting.length > 0 && (emailOpen() || nextOnItsWay())));
  if (!waiting.length && !pick && !next && !(act ? cursorSettling() : cursorMovingOn())) return false;
  /*
   * z right after e shows the email on a copy while Gmail's cursor is still
   * leaving its row: the key is for that copy. It waited, and then acted on
   * the row hidden under the copy: l opened on another email (live
   * 2026-12-22, Q198).
   */
  // (Not behind a label picked there before Gmail's labels were in: that goes first. The e was lost, Q322.)
  if (!waiting.length && snapshotUp() && !pickOnItsWay()) return false;
  // (Gmail's label menu may have the focus then: its box is not where they type.)
  if ((isTypingTarget(e) && !pick) || (emailOpen() && !next) || (anyRowChecked() && !pick && !waiting.length) || inTrashOrSpam() || pickerShown()) return false;
  if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return false;
  if (!act && !pick && !next && currentZone() !== 'list') return false;
  if (e.key === 'e' && (!pick || pickBeingDone()) && !next && archiveAhead(e)) return true;
  const seenRow = pick && !snapshotUp() && !waiting.length && !MOVES.has(e.key) ? cursorRow() : null;
  toWait({ key: e.key, code: e.code, keyCode: e.keyCode, on: snapshotUp() && pick && !waiting.length ? snapshotTarget()?.id : seenRow && !isOut(seenRow) ? rowId(seenRow) : null });
  if (e.key === 'l') pickerDue(() => (waiting.length = 0));
  dbg('key', e.key, next ? '→ waits for the next email' : '→ waits for Gmail cursor to move on');
  if (!waitTimer) waitForCursor(Date.now());
  return true;
}

/** The picker on the copy, at once (set by the key layer). */
let aheadOnCopy: () => boolean = () => false;

onKeyForList((e) => {
  if (e.key === 'l') {
    if (snapshotUp() && aheadOnCopy()) return dbg('key l → label picker on the copy, the last label still going on');
    pickerDue(() => (waiting.length = 0));
  }
  toWait({ key: e.key, code: e.code, keyCode: e.keyCode });
  dbg('key', e.key, '→ waits for the label menu to go');
  if (!waitTimer) waitForCursor(Date.now());
});

/** A key we made ourselves has no keyCode, and Gmail takes none without. */
const KEY_CODES: Record<string, number> = { e: 69, m: 77, s: 83, '#': 51, '!': 49 };
/** Gmail's own key, for the email under its cursor or in the pane: not for rows already out. */
function sendGmails(k: Waiting, ticked = anyRowChecked()) {
  const send = () => sendPageKey(k.key, k.code, k.keyCode, false, 'body');
  if (k.key === 'x' || ticked || !ticksOffFirst(send)) send();
}

function waitForCursor(t0: number) {
  waitTimer = window.setTimeout(() => {
    waitTimer = 0;
    if (!waiting.length) return pickerNotDue();
    if (bundleOnScreen() !== waitingOn) {
      dbg('key', waiting.map((k) => k.key).join(' '), '→ given up, another bundle is on screen');
      waiting.length = 0;
      return pickerNotDue();
    }
    if (nextOnItsWay() && Date.now() - t0 < 2600) return waitForCursor(t0);
    if (splitPane() && emailOpen() && !snapshotUp() && !picker.peek()) {
      const k = waiting.shift()!;
      dbg('key', k.key, '→ the next email is in the pane');
      const ev = new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true });
      replays.add(ev);
      if (MARKS.has(k.key) || document.body.dispatchEvent(ev)) sendGmails(k);
      if (k.key === 'l') waiting.length = 0; // the picker has the keyboard now
      else if (waiting.length) waitForCursor(Date.now());
      return;
    }
    // Not on the rows under a copy: the user sees another list (Q198).
    const row = snapshotUp() || cursorMovingOn() || gmailCursorPending() || picker.peek() || pickerClosing() ? null : (cursorRow() ?? (waiting[0]!.key === 'l' && Date.now() - t0 > 250 ? ensureCursorRow() : null)); // the row with the cursor can have left for its label
    if (!row) {
      if (Date.now() - t0 < 1600 || ((pickOnItsWay() || pickedAhead() || pickBeingDone() || labelRowBusy()) && Date.now() - t0 < 6000)) return waitForCursor(t0);
      dbg('key', waiting.map((k) => k.key).join(' '), '→ given up, no row for it:', snapshotUp() ? 'copy up' : cursorMovingOn() ? 'cursor moving on' : gmailCursorPending() ? 'cursor pending' : picker.peek() ? 'picker open' : pickerClosing() ? 'picker closing' : 'no cursor');
      waiting.length = 0;
      pickerNotDue();
      return;
    }
    const k = waiting.shift()!;
    // Its label took that email out of this list: not the one after it, which nobody meant (it was archived, QA 2026-12-23, Q322).
    if (k.on && ACTS.has(k.key) && k.key !== 'l' && rowId(row) !== k.on) {
      dbg('key', k.key, '→ given up, its email has left the list', k.on);
      waiting.length = 0;
      return pickerNotDue();
    }
    dbg('key', k.key, '→ Gmail cursor moved on, now', row.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? '');
    if (k.key === 'l') {
      row.focus({ preventScroll: true });
      const picked = pickedAhead();
      if (!openLabelPicker(anyRowChecked() ? null : row)) pickerNotDue();
      if (!picked) waiting.length = 0; // the picker has the keyboard now
      else if (waiting.length) waitForCursor(Date.now());
      return;
    }
    row.focus({ preventScroll: true });
    if (MOVES.has(k.key)) {
      const down = k.key === 'j' || k.key === 'ArrowDown';
      noteCursorMove();
      stepCursor(down ? 1 : -1);
    } else {
      const ev = new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true });
      replays.add(ev);
      // Gmail's part, for a tick, a star or the rows ticked: it takes only a key with a keyCode.
      const mark = MARKS.has(k.key);
      // (Asked before: rows on their way out by it no longer count as ticked.)
      const ticked = anyRowChecked();
      if ((mark || row.dispatchEvent(ev)) && (mark || ticked)) sendGmails(k, ticked);
    }
    if (waiting.length) waitForCursor(Date.now());
  }, 20);
}

function dropWaiting(e: KeyboardEvent) {
  if (!waiting.length || !e.isTrusted || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
  dbg('key', e.key, '→ drops', waiting.length, 'waiting key(s)');
  waiting.length = 0;
}

function rowTarget(e: Event): boolean {
  const t = e.composedPath()[0];
  return t instanceof Element && !!t.closest('tr.zA');
}

/** Any row ticked in Gmail's list (then e is Gmail's own: archive the selection). */
function anyRowChecked(): boolean {
  // Not a row we are taking out: Gmail keeps the row it archives ticked until
  // it goes (~0.4s live). Read as the user's tick, the next e went to Gmail,
  // which archived nothing, and 3 quick e archived 2 (QA Q16, 2026-12-18).
  return visibleRows().some((r) => !isOut(r) && r.querySelector('[role="checkbox"][aria-checked="true"]'));
}

/** Gmail's own label menu (body > div.J-M with label checkboxes) is on screen. */
function gmailLabelMenuShown(): boolean {
  return [...document.querySelectorAll<HTMLElement>('body > div[role="menu"].J-M')].some((m) => shownPopup(m) && !!m.querySelector('[role="menuitemcheckbox"]'));
}

/** A Gmail menu, popup or dialog is showing: Esc belongs to it. */
export function popupOpen(): boolean {
  return [...document.querySelectorAll<HTMLElement>('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')].some((n) => shownPopup(n));
}

/**
 * The open email's sender details ("to me" and its arrow) are out: a plain
 * div.ajA with no role. Esc closes that box in Gmail and the email stays;
 * ours closed the whole email (live 2026-12-22, QA Q163).
 */
function senderDetailsShown(): boolean {
  return [...document.querySelectorAll<HTMLElement>('div[role="main"] .ajA')].some(shownPopup);
}

/**
 * Gmail's attachment viewer is up (?projector=1 in the hash, a full-window
 * [role=dialog].aLF-aPX): every key is the viewer's, none ours.
 */
const VIEWER_STEP = new Set(['ArrowUp', 'ArrowDown']);
export function viewerOpen(): boolean {
  if (/[?&]projector=1/.test(location.hash)) return true;
  // Not shownPopup: the viewer is position: fixed (no offsetParent). Gmail keeps it, hidden, once closed.
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"].aLF-aPX')].some((n) => {
    const cs = getComputedStyle(n);
    return n.getBoundingClientRect().height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && !n.closest('[aria-hidden="true"]');
  });
}

/*
 * Gmail keeps a popup it closed in the page, hidden but laid out: its image
 * viewer stays as a full-window [role=dialog] with visibility hidden and
 * opacity 0 once you have opened an image (live 2026-12-16). Counted as
 * open, it made every later l Gmail's (its old label menu) and our keys
 * stop until a reload.
 */
function shownPopup(n: HTMLElement): boolean {
  if (n.offsetParent === null || n.getBoundingClientRect().height <= 0) return false;
  if (n.closest('[aria-hidden="true"]')) return false;
  const cs = getComputedStyle(n);
  if (cs.visibility === 'hidden' || cs.opacity === '0') return false;
  return typeof n.checkVisibility === 'function' ? n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
}

function describeTarget(e: Event): string {
  const t = e.composedPath()[0] as HTMLElement | undefined;
  if (!t || !t.tagName) return String(t);
  const role = t.getAttribute?.('role');
  return t.tagName.toLowerCase() + (role ? `[role=${role}]` : '') + (t.className && typeof t.className === 'string' ? '.' + t.className.split(/\s+/).slice(0, 3).join('.') : '');
}

/**
 * The cursor row is the last one in a label bundle: emptying it finishes the
 * bundle, so do what Shift+E does (fold it, go on to the next one). A plain
 * e or d there left Gmail's bare "No messages matched" search on screen, with
 * no bundle and no header (QA 2026-12-12).
 */
function lastOfBundle(): Bundle | null {
  if (!prefs.peek().autoAdvance) return null;
  const b = bundleHere();
  if (!b || b.kind === 'home') return null;
  return visibleRows().length === 1 ? b : null;
}

// Gmail's inbox tabs, as Move to lists them: moving there keeps the conversation in the inbox.
const INBOX_TABS = new Set(['Primary', 'Social', 'Promotions', 'Updates', 'Forums']);

/** Gmail archives or deletes the ticked rows itself: in a bundle they slide out now (QA Q20). */
function tickedOut(what: string) {
  if (emailOpen() || !archiveRemovesRow() || inTrashOrSpam()) return;
  const rows = visibleRows().filter((r) => !isOut(r) && r.querySelector('[role="checkbox"][aria-checked="true"]')) as HTMLElement[];
  if (!rows.length) return;
  // All of them: the bundle is cleared, on to the next one once Gmail is done.
  if (rows.length >= visibleRows().filter((r) => !isOut(r)).length) return moveOnOnceEmpty(rows);
  dbg(what, '→', rows.length, 'ticked rows slide out');
  rowsOut(rows);
}

/** Gmail's list has a row after `row` (before it, for -1): the email Gmail goes on to by itself when `row`'s is taken out. */
function rowBeside(row: Element, dir: 1 | -1): boolean {
  const next = (r: Element) => (dir > 0 ? r.nextElementSibling : r.previousElementSibling);
  for (let r = next(row); r; r = next(r)) if (r.matches('tr.zA')) return true;
  return false;
}

/**
 * e, d, #, m, ! or [ ] on the email open in the split pane, in a bundle: Gmail
 * shows the next email at once but keeps the archived row in the list
 * ~0.85s, then it pops out and the rows below jump (QA Q30, 2026-12-18).
 * It slides out now, as on e in the list. Returns whether it did.
 * `stays`: the email stays open (a label taken off it): Gmail shows no other one.
 */
function openRowOut(what: string, stays = false): boolean {
  if (!splitPane() || !archiveRemovesRow() || inTrashOrSpam() || anyRowChecked()) return false;
  const row = openEmailRow();
  if (!row || isOut(row)) return false;
  /*
   * Gmail's cursor is Gmail's to move here, not ours (rowsOut: 'gmail'), wherever its list has an email to go
   * on to. Whatever takes the open email out of the list, Gmail goes on to the next one by itself: its cursor
   * leaves the row 140-200ms after it got the key, for the email after the one it took out (plain Gmail, live
   * 2026-12-24). We also sent it a j once the row had faded (0.17s after the key), whenever its cursor was
   * still on that row: at about the same moment.
   * - A j Gmail acted on after its own step went one email further: the email was archived, and the pane
   *   showed the one TWO below. The one right below was skipped, and the one that came up was marked read
   *   unseen (live 2026-12-24: 1 of 2 and 1 of 6; the j went out on a plain e too). A j it acted on before
   *   its own step did nothing: that step goes to the email after the archived one wherever the cursor is.
   * - With the key waiting for a label still going on (afterLabel), the j reached Gmail before the key did.
   *   Gmail went to the next email, and the key found the pane empty and did nothing, or was done on that
   *   next email: Gmail does a key on whatever is open by then (live 2026-12-24, an e and a j sent together
   *   archived the email below). The open email was not archived and its row came back 3.4s later (CI
   *   2026-12-24, 5 of 10 with ten at once).
   */
  if (lastLeft(row)) {
    return moveOnFromOpen(row, () => {
      dbg(what, 'on the last open email → its row slides out, then the next bundle');
      if (!stays) keepForUndo();
      rowsOut([row], true);
    });
  }
  dbg(what, 'on the open email → its row slides out');
  const dir = what === ']' ? -1 : 1;
  if (!stays) {
    keepForUndo();
    noteArchiving();
    stepOffLeaving(row, dir);
  }
  /*
   * At the end of its list Gmail has no email to go on to. The one it took out stays in the pane, and its cursor
   * goes to the row above only once the row is gone, 0.8-1s after the key (plain Gmail, live 2026-12-24, 4 of 4;
   * ] at the top of a list is taken to be the same). With nothing sent, ↑ then went on from that row, and the
   * email right above the archived one never showed. There the cursor is ours to move, as it always was: no step
   * of Gmail's own is on its way for ours to fall together with.
   */
  rowsOut([row], stays || (rowBeside(row, dir) ? 'gmail' : false));
  /*
   * Gmail shows the next email in the pane. One it has to fetch (unread,
   * live) leaves the pane empty ~0.3-0.7s first, and read as "closed" the pane
   * went away: the list went full width, its scroll was cut to the shorter
   * list, and when the email came the list was 2000px off and the open row
   * out of sight (QA Q134, 2026-12-21). An email is on its way, as after a click.
   */
  if (!stays) notePick();
  return true;
}

export function installKeyLayer(opts: { toggleKey: string; onToggle: () => void }): () => void {
  // First, so its keydown listener runs before the ones below that start a hold.
  const stopHold = installReaderHold();
  trackInput();
  const stopReplyDrafts = trackReplyDrafts();
  setOnMissed(fillLabel);
  const seen = new WeakSet<Event>();
  /** The cursor's row as an arrow was pressed, before Gmail had the key. */
  let fromRow: HTMLElement | null = null;
  const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', opts.toggleKey]);
  const log = (e: KeyboardEvent, what: string) => {
    if (ARROWS.has(e.key)) dbg('key', e.key, '→', what, '| target:', describeTarget(e), '| zone:', zone.peek());
  };
  const onKey = (e: KeyboardEvent) => {
    // We listen on both document and window (after Gmail on each); act once.
    if (seen.has(e)) return;
    seen.add(e);
    if (!e.isTrusted || isGoKey(e)) return;
    if (keyLayerPaused.value) return log(e, 'skipped: probe running');
    if (viewerOpen()) return log(e, "skipped: Gmail's attachment viewer");
    if (e.defaultPrevented) {
      // ↑ ↓ with the focus on a row are Gmail's own: they stop on a row archived a moment ago, that nobody sees (e, ↑ 0.8s later: ↑ lost, live 2026-12-22, Q246).
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !emailOpen() && e.target instanceof Element && e.target.closest('tr.zA')) stepOffLeaving(fromRow, e.key === 'ArrowDown' ? 1 : -1);
      return log(e, 'skipped: Gmail handled it');
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return log(e, 'skipped: typing target');
    // Events from inside our panel are the panel's business.
    if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
    // Nothing below is about another key: no need to measure the list for it (z: a whole page styled again, Q252).
    if (!ARROWS.has(e.key)) return void (zone.peek() === 'panel' && (zone.value = currentZone()));
    log(e, `handling (reader ${readerOpen.value ? 'open' : 'closed'}, split ${splitView.value})`);

    if (e.key === opts.toggleKey && !e.shiftKey && keyOn('collapse')) {
      e.preventDefault();
      opts.onToggle();
      return;
    }
    if (e.shiftKey) return;

    const z = currentZone();
    zone.value = z;
    if (z === 'list') {
      if (!visibleRows().length) return;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          noteCursorMove();
          stepCursor(1);
          return;
        case 'ArrowUp':
          e.preventDefault();
          noteCursorMove();
          stepCursor(-1);
          return;
        case 'ArrowRight':
          e.preventDefault();
          openCursorRow('body');
          return;
        case 'Enter':
          // Gmail opens on Enter itself; we only follow focus into the email.
          // With no cursor row Gmail has nothing to open: do what → does.
          if (!cursorRow() && !rowTarget(e)) {
            e.preventDefault();
            openCursorRow('body');
            return;
          }
          afterOpen();
          return;
        case 'Escape':
          // Split view with an email open and focus on the list: close it.
          if (!emailOpen()) return;
          e.preventDefault();
          closeEmail();
          return;
        case 'ArrowLeft':
          e.preventDefault();
          expandPanel();
          focusPanel({ fromList: true });
          return;
      }
    } else {
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          const s = readerScroller();
          if (!s) return;
          if (s.contains(document.activeElement)) return; // the browser scrolls it natively
          e.preventDefault();
          s.scrollBy({ top: e.key === 'ArrowDown' ? SCROLL_STEP : -SCROLL_STEP, behavior: 'smooth' });
          return;
        }
        case 'ArrowLeft':
        case 'Escape':
          e.preventDefault();
          closeEmail();
          return;
      }
    }
  };
  /*
   * The exceptions to "after Gmail". Gmail treats its list as a grid (← and →
   * move between cells, ← from the first cell jumps to its sidebar) and it
   * eats ↑ ↓ Esc on an open email's heading. So we see these first:
   * - ← closes an open email, else goes to our panel.
   * - → in the list opens the email under Gmail's cursor.
   * - In an open email: ↑ ↓ scroll it, Esc closes it.
   * Never in fields, menus or dialogs, and never in Gmail's sidebar.
   */
  const CAPTURED = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'e', 'E', 'd', 'D', '#', 'j', 'k', 'v', 'V', 'l', ' ', '[', ']', 'm', '!', ...MARKS]);
  /*
   * A label just picked for the open email, not on yet: Gmail's label menu is about the email in the
   * pane, and an e or d brought the next one there: that one got the label (QA 2026-12-23, Q326).
   */
  const afterLabel = (send: () => void) => {
    if (!pickBeingDone()) return false;
    dbg('key → Gmail gets it after the label');
    void until(() => !pickerClosing(), 6000).then(send);
    return true;
  };
  /** Gmail's own key goes on to it, or once the ticks of rows already out are gone. */
  const passOn = (e: KeyboardEvent) => {
    if (anyRowChecked()) return;
    const send = () => sendPageKey(e.key, e.code, e.keyCode || KEY_CODES[e.key]!, e.shiftKey, 'body');
    seen.add(e);
    e.preventDefault();
    if (afterLabel(send)) return e.stopImmediatePropagation();
    if (ticksOffFirst(send)) return e.stopImmediatePropagation();
    // The row's leaving is on screen first.
    e.stopPropagation();
    afterPaint(send);
  };
  const onCapture = (e: KeyboardEvent) => {
    if (!CAPTURED.has(e.key) || !(e.isTrusted || replays.has(e)) || keyLayerPaused.value || isGoKey(e) || viewerOpen()) return;
    // → and ← before the email is there: it opened all the same, and the panel had the keys (Q263).
    // (Not one back from a z in the pane: that is closed below.)
    if (CLOSES.has(e.key) && !waiting.length && openOnItsWay() && !returningShown() && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e) && !popupOpen()) {
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      openAsked = -Infinity;
      dropPick(cursorRow());
      return log(e, 'claimed before Gmail: the email on its way need not open');
    }
    // It would close the email before its label is on, and the label was lost (Q326).
    if (CLOSES.has(e.key) && e.isTrusted && emailOpen() && pickBeingDone() && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      const k = new KeyboardEvent('keydown', { key: e.key, code: e.code, bubbles: true, cancelable: true, composed: true });
      replays.add(k);
      afterLabel(() => void document.body.dispatchEvent(k));
      return;
    }
    if (keyWaitsForCursor(e)) {
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    dropWaiting(e);
    if (MARKS.has(e.key)) return e.key === 's' && !e.shiftKey && !isTypingTarget(e) ? passOn(e) : undefined; // Gmail's own
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.isTrusted) fromRow = cursorRow();
    // Gmail's own j / k: it moves its cursor a moment later.
    if ((e.key === 'j' || e.key === 'k') && e.isTrusted && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e)) {
      if (!emailOpen()) noteCursorMove();
      stepOffLeaving(cursorRow(), e.key === 'j' ? 1 : -1);
    }
    if ((e.key === 'e' || e.key === 'd' || e.key === '#' || e.key === '[' || e.key === ']' || e.key === 'm' || e.key === '!') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e) && !e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) noteListAction();
    if (e.key === 'v' || e.key === 'V') {
      // v in a pinned bundle: View all (archived too), and back. Any case (Caps Lock), never with Shift.
      // Gmail's own v (Move to) keeps working on an open email and on ticked rows.
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e) || !keyOn('viewAll')) return;
      if (emailOpen() || anyRowChecked()) return;
      if (!toggleViewAll()) return;
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: view all');
      return;
    }
    // Any case: with Caps Lock on, Shift+E arrives as a lower-case e with shiftKey,
    // and Gmail then archived the open email (live, 2026-12-14).
    if (/^[eEdD]$/.test(e.key) && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Shift+E / Shift+D are gone (Jay 2026-12-14: e and d are enough; in the
      // panel they clear the bundle). Never let Gmail see a shifted e: some
      // builds treat it as plain e and would archive the row by surprise.
      if (isTypingTarget(e)) return;
      if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      return log(e, 'claimed: shifted e/d, ignored');
    }
    if (e.key === 'l' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && keyOn('label')) {
      /*
       * Our label picker, wherever the keyboard is: a row (no tick needed),
       * the ticked rows, the open email. With focus on a button of the
       * bundles panel, on one of Gmail's toolbar buttons or nowhere, l went
       * to Gmail: its old label menu on an open email, nothing in the list
       * (Jay 2026-12-16, after clicking the panel's fold button or using the
       * picker once). Then it is the row Gmail's cursor is on.
       */
      if (picker.peek() || isTypingTarget(e)) return;
      // Gmail's own label menu on screen (opened with its toolbar button): its l closes it.
      if (gmailLabelMenuShown()) return;
      if (snapshotUp() || popupOpen()) {
        // Never Gmail's: its old label menu came up (Jay 2026-12-17). While a
        // copy of the list stands in (a bundle loading), the picker opens once
        // the rows are in; over another of Gmail's menus or dialogs, nothing.
        seen.add(e);
        e.preventDefault();
        e.stopPropagation();
        if (popupOpen()) return log(e, 'claimed: l over a Gmail popup, ignored');
        if (labelAhead()) return log(e, 'claimed: label picker, its row once the list is in');
        log(e, 'claimed: l waits for the list');
        const t0 = Date.now();
        const later = window.setInterval(() => {
          if (snapshotUp() && Date.now() - t0 < 3000) return;
          clearInterval(later);
          if (picker.peek()) return;
          if (!snapshotUp() && !popupOpen()) {
            const r = emailOpen() || anyRowChecked() ? null : ensureCursorRow();
            if (openLabelPicker(r)) return;
          }
          pickerNotDue();
        }, 50);
        pickerDue(() => clearInterval(later));
        return;
      }
      const open = emailOpen();
      const inHost = e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined);
      const row = open || anyRowChecked() ? null : ((inHost ? null : targetRow(e)) ?? ensureCursorRow());
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      // While the last picker closes the row it was on may be leaving, with
      // Gmail's cursor not yet on the next one: it opens once that is done.
      if (!open && !row && !anyRowChecked() && !pickerClosing()) return log(e, 'claimed: l with nothing to label');
      log(e, 'claimed before Gmail: label picker');
      openLabelPicker(row);
      return;
    }
    const plainD = e.key === 'd' && !e.shiftKey;
    if ((e.key === '#' || plainD) && inTrashOrSpam()) {
      if (!plainD || isTypingTarget(e) || e.ctrlKey || e.metaKey || e.altKey) return; // # stays Gmail's own
      // Never Gmail's d (compose in a new tab), and no delete forever from a d.
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      return log(e, 'claimed: d in Trash or Spam, ignored');
    }
    // d in the panel is the panel's own (trash the bundle under its cursor,
    // ui/panel/Panel.tsx). Claiming it here stopped it before the panel: d
    // in the panel did nothing (Jay 2026-12-17), while e (claimed later) worked.
    const fromPanel = e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined);
    if ((e.key === '#' || plainD) && fromPanel) return;
    if ((e.key === '#' || plainD) && keyOn('deleteRow') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e)) {
      // Like e: with no row ticked, delete the row under the cursor.
      // d does the same as #. Gmail's own d (compose in a new tab) never runs:
      // in an open email or on ticked rows it becomes Gmail's #, elsewhere nothing.
      const row = emailOpen() || anyRowChecked() ? null : targetRow(e);
      if (emailOpen() || !row || anyRowChecked()) {
        // Asked before they slide out: then none counts as ticked, and d never
        // reached Gmail. The rows went and came back 4s later, nothing deleted (2026-12-22, Q186).
        const ticked = anyRowChecked();
        if (!emailOpen() && ticked) tickedOut('delete');
        if (!plainD) {
          // Gmail's own # on the open email: the same motion as d.
          if (emailOpen() && !anyRowChecked()) {
            if (openRowOut('#')) followNext(1, false);
            passOn(e);
          }
          return;
        }
        seen.add(e);
        e.preventDefault();
        e.stopPropagation();
        if (!emailOpen() && !ticked) return log(e, 'claimed: d with nothing to delete');
        log(e, 'claimed before Gmail: d = #');
        if (emailOpen() && !anyRowChecked()) {
          followNext(1, !openRowOut('d'));
          holdReaderFocus(focusReader);
        }
        const send = () => sendPageKey('#', 'Digit3', 51, true, 'active');
        if (ticked) send();
        else if (!afterLabel(send) && !ticksOffFirst(send)) afterPaint(send);
        return;
      }
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      const lastD = lastOfBundle();
      if (lastD) {
        log(e, 'claimed before Gmail: delete the last row = trash the bundle');
        void deleteBundle(lastD);
        return;
      }
      log(e, 'claimed before Gmail: delete cursor row');
      oneOut(row as HTMLElement, 'd');
      return;
    }
    if (e.key === ' ') {
      // Right split, an email open: Space / Shift+Space page through it (↓ ↑ go to the next / previous email).
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e) || !emailOpen() || !splitPane()) return;
      const t = e.composedPath()[0];
      if (t instanceof Element && t.closest('button, a[href], [role="button"], [role="link"], [role="checkbox"], [role="tab"], [role="option"], [role="menuitem"]')) return;
      if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
      if (!pageEmail(e.shiftKey ? -1 : 1)) return;
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      return log(e, 'claimed before Gmail: page through the email');
    }
    /*
     * Gmail's m (Mute) and ! (Report spam) take the conversation out of the
     * inbox, as e does: in a bundle Gmail kept the row ~1-1.4s, then it
     * popped (live 2026-12-18, Q40). Gmail does the work; the row leaves as
     * on e, and on the open email the pane moves to the next one with it.
     */
    if ((e.key === 'm' || e.key === '!') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e) && !inTrashOrSpam()) {
      if (e.composedPath().some((n) => n instanceof HTMLElement && (n.dataset.gbHost !== undefined || n.getAttribute('role') === 'navigation'))) return;
      const opened = emailOpen();
      if (!opened && anyRowChecked()) tickedOut(e.key);
      else if (opened && !anyRowChecked() && splitPane() && archiveRemovesRow()) {
        followNext(1, !openRowOut(e.key));
        holdReaderFocus(focusReader);
        passOn(e);
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (isTypingTarget(e)) return;
    if (e.composedPath().some((n) => n instanceof HTMLElement && (n.dataset.gbHost !== undefined || n.getAttribute('role') === 'navigation'))) return;
    const claim = (what: string) => {
      seen.add(e);
      e.preventDefault();
      e.stopPropagation();
      log(e, 'claimed before Gmail: ' + what);
    };
    const open = emailOpen();

    /*
     * ↓ ↑ with focus left on a button of Gmail's list toolbar (clicked, or
     * Esc out of its menu: . then Esc leaves it on More). Gmail's menu
     * buttons open their menu on ↓ ↑ with the first item lit, "Mark all as
     * read" under More, so ↓ then Enter marked the whole bundle read (live
     * 2026-12-19). In the list ↓ ↑ move the cursor, from there too. And from
     * nowhere (the page body): Gmail redrew the list under the focused row, and
     * its own ↓ from there goes to its sidebar.
     */
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open && visibleRows().length) {
      const t = e.composedPath()[0];
      const button = t instanceof Element ? t.closest('div[role="main"] [gh="tm"] [role="button"]') : null;
      const nowhere = onPage(t) && !swapping() && !popupOpen();
      if (nowhere || (button && button.getAttribute('aria-expanded') !== 'true')) {
        const down = e.key === 'ArrowDown';
        claim(nowhere ? 'list step from the page' : 'list step from the list toolbar');
        (button as HTMLElement | null)?.blur();
        if (!homeStep(down ? 1 : -1)) stepCursor(down ? 1 : -1);
        return;
      }
    }

    // Gmail's [ and ]: archive the open email and show the one above / below.
    // Gmail does it; its row slides out and the pane moves with it.
    if ((e.key === '[' || e.key === ']') && open && !inTrashOrSpam()) {
      if (openRowOut(e.key)) followNext(e.key === ']' ? -1 : 1, false);
      if (open) passOn(e);
      return;
    }


    if (e.key === 'e' && keyOn('archiveRow') && !inTrashOrSpam()) {
      // Gmail's e in the list needs a selected row ("No conversations
      // selected"). With none selected, archive the row under the cursor:
      // select it (x), then e. Gmail removes it and keeps the cursor here.
      const row = open || anyRowChecked() ? null : targetRow(e);
      if (!row) {
        if (!open && anyRowChecked()) tickedOut('e');
        // Gmail's own e on the open email: it shows the next one; give it the ↓ motion.
        if (open && !anyRowChecked() && splitPane() && archiveRemovesRow()) {
          followNext(1, !openRowOut('e'));
          holdReaderFocus(focusReader);
          passOn(e);
        } else if (open && !anyRowChecked() && !splitPane() && activeKey.peek()) {
          // No reading pane, in a bundle or Home (Gmail searches): Gmail keeps
          // the archived email on screen. Go back to the list, as the inbox does.
          const b = bundles.peek().find((x) => x.key === activeKey.peek());
          archiveAndGoBack(backToListKeepUndo, archiveRemovesRow(), () => {
            if (b) moveOnFrom(b);
          });
        }
        return;
      }
      if (!archiveRemovesRow()) {
        // Home, a label, Sent, a search: Gmail keeps the row, only its Inbox chip goes.
        claim('archive cursor row in place');
        archiveInPlace(row as HTMLElement);
        return;
      }
      const lastE = lastOfBundle();
      if (lastE) {
        claim('archive the last row = archive the bundle');
        void archiveBundle(lastE);
        return;
      }
      claim('archive cursor row');
      // One motion: the row slides out with its tick never showing (lib/keys/rowOut).
      oneOut(row as HTMLElement, 'e');
      return;
    }

    if (e.key === 'ArrowLeft') {
      // An open email always closes first, wherever focus is (list or pane).
      // Only with no email open does ← go on to the panel.
      if (open || returningShown()) {
        claim('close email');
        closeEmail();
        return;
      }
      // From the list, or from nowhere in particular (an empty result leaves
      // focus on the page body). Elsewhere, Gmail keeps its own ←.
      const t = e.composedPath()[0];
      const fromPage = onPage(t);
      if (!fromPage && !(t instanceof Element && t.closest('div[role="main"]'))) return;
      claim('focus panel');
      expandPanel();
      focusPanel({ fromList: true });
      return;
    }

    if (e.key === 'Escape') {
      if (!(open || returningShown()) || popupOpen()) return;
      // Its box is gone by the time the key gets to onKey: that one leaves it alone too.
      if (senderDetailsShown()) return void seen.add(e);
      claim('close email');
      closeEmail();
      return;
    }

    const z = currentZone();
    zone.value = z;
    const step = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
    if (step && (open || swapping()) && splitPane()) {
      // Right split, an email open: ↓ ↑ (and Gmail's j k) open the next / previous
      // email in the pane, which stays (Jay 2026-12-16). Home keeps its section order.
      if (homeActive() && stepEmailWith(step, e.repeat, () => homeStep(step, true), () => void homeStep(step))) {
        holdReaderFocus(focusReader);
        return claim('home step');
      }
      if (homeStep(step)) return claim('home step');
      if (stepEmail(step, e.repeat)) {
        holdReaderFocus(focusReader);
        return claim(step > 0 ? 'next email' : 'previous email');
      }
    }
    // An empty list: the arrows go on in our panel. Gmail took them as a move
    // to its own sidebar, which slid out over the panel (Jay 2026-12-22, Q167).
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open && !visibleRows().length && !snapshotUp() && emptyListShown()) {
      const t = e.composedPath()[0];
      if (onPage(t) || (t instanceof Element && t.closest('div[role="main"]'))) {
        claim('empty list: on in the panel');
        expandPanel();
        focusPanel({ step });
        return;
      }
    }
    // Home in sections: rows show in section order, not Gmail's date order.
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'j' || e.key === 'k') && z === 'list') {
      if (homeStep(e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1)) claim('home step');
      return;
    }
    if (e.key === 'j' || e.key === 'k') return;
    if (e.key === 'ArrowRight') {
      if (!visibleRows().length && !snapshotUp() && performance.now() - enteredAt < 3000) {
        /*
         * Just entered from the panel and Gmail's list isn't in yet (no
         * snapshot: an email was open). Gmail took → as its own grid key and
         * nothing opened (live 2026-12-17, X1). Open once the list is in.
         */
        claim('open email once the list is in');
        void until(() => visibleRows().length > 0, 3000).then((ok) => {
          if (ok && currentZone() === 'list') openCursorRow('body');
        });
        return;
      }
      if (z !== 'list' || !visibleRows().length) return;
      claim('open email');
      openCursorRow('active');
      return;
    }

    // ↑ ↓ in an open email scroll it. In the list, Gmail moves its own cursor.
    if (!open || z !== 'reader') return;
    const s = readerScroller();
    if (!s) return;
    claim('scroll email');
    scrollReader(s, e.key === 'ArrowDown' ? SCROLL_STEP : -SCROLL_STEP, e.repeat);
  };
  /*
   * While a snapshot stands in for Gmail's list, the list isn't there yet:
   * keys that act on it are held, and replayed once the real rows are in.
   */
  const HOLD = new Set(['ArrowUp', 'ArrowDown', 'ArrowRight', 'Enter', 'j', 'k', 'o', 'x', 'e', 'd', 's', '#', 'm', '!', '[', ']']);
  /*
   * e, d and # held went to Gmail as they were, and it had no row ticked: z,
   * then e while the list came back (~3s live), did nothing. And d was not
   * held at all: it deleted the email Gmail's cursor was on in the list hidden
   * under the copy, another one than the user saw it on (2026-12-22, Q184).
   * Each goes with the email the copy's cursor was on (`on`), and acts on that
   * one only.
   */
  const ROW_KEYS = new Set(['e', 'd', '#']);
  /** Sent on as if pressed on Gmail's row now: our own part first, then Gmail's. */
  const AS_PRESSED = new Set([...ROW_KEYS, 'm', '!', '[', ']']);
  type HeldKey = { key: string; code: string; keyCode: number; shift: boolean; bundle: string | null; on: string | null; act?: undefined; /** The e or d on the copy's last row it stands for. */ was?: Out };
  /** e, d on a row that left the copy at once: Gmail takes it out before its list shows. */
  /** Or labels picked there (Q204): they stay in its order, `leaves` when that takes it out of the list. */
  /** `more`: the other rows ticked with it, in one go, so they have one Undo. */
  type Out = { act: 'archive' | 'delete' | 'label'; id: string; bundle: string; more?: string[]; picks?: LabelPicks; leaves?: boolean; /** It was clicked open first. */ clicked?: boolean };
  const idsOf = (o: Out) => [o.id, ...(o.more ?? [])];
  const isOutAct = (k: HeldKey | Pick | Out): k is Out => k.act === 'archive' || k.act === 'delete' || k.act === 'label';
  const isMove = (k: HeldKey | Pick | Out) => 'key' in k && MOVES.has(k.key);
  // Keys, and clicks on a row of the copy (copyPick), in the order they came.
  let held: (HeldKey | Pick | Out)[] = [];
  /*
   * The bundle the user sees under the snapshot. A bundle clicked while Gmail
   * loads another shows at once and waits its turn: Gmail's address (and so
   * activeKey) is still on the other one. Right after a navigation, activeKey
   * follows the address only on our next frame. Shift+E there named and
   * cleared the wrong bundle, or nothing (QA 2026-12-13).
   */
  const keyOnScreen = () => {
    const h = heldView.peek();
    return h ? h.key : keyForHash();
  };
  /** The bundle on the copy, when the copy has one row left: e or d there clears it, and we go on to the next. */
  const lastOnCopy = (key: string | null) => (prefs.peek().autoAdvance && leftOnSnapshot() === 1 ? bundles.peek().find((b) => b.key === key && b.kind !== 'home') : undefined);
  const isOpening = (k: HeldKey | Pick | Out) => k.act === 'open' || ('key' in k && OPENS.has(k.key));
  // Moves, ticks and stars since are not what z undoes. (Nor where ← left the cursor: e, ←, z on a copy
  // undid the e before it in Gmail, another email, QA 2026-12-23, Q293.)
  const moved = (k: HeldKey | Pick | Out) => isMove(k) || k.act === 'cursor';
  /** What z is for on the copy: the last to leave it that Gmail doesn't know of yet. -1: none, it is for Gmail. */
  const heldOut = () => {
    let at = held.length - 1;
    while (at >= 0 && (moved(held[at]!) || isOpening(held[at]!) || held[at]!.act === 'tick' || held[at]!.act === 'star' || ('key' in held[at]! && 'xs'.includes((held[at] as HeldKey).key)))) at--;
    const last = held[at];
    return last && (isOutAct(last) || ('was' in last && last.was)) && last.bundle === keyOnScreen() ? at : -1;
  };
  const onHold = (e: KeyboardEvent) => {
    // ← or Esc after an email was opened on the copy: it need not open (it did, and the panel had the keys).
    if (CLOSES.has(e.key) && snapshotUp() && e.isTrusted && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && held.some(isOpening) && !isTypingTarget(e)) {
      const at = held.findIndex(isOpening);
      const k = held[at]!;
      // The cursor stays on it.
      held = [...held.slice(0, at), ...(k.act === 'open' ? [{ ...k, act: 'cursor' as const }] : [])];
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      return dbg('key', e.key, '→ the email opened on the copy stays closed');
    }
    const undo = e.key === 'z' && !e.shiftKey;
    // The copy is gone, the keys held on it are going to Gmail's list: this one after them.
    if (late && !snapshotUp() && e.isTrusted && (HOLD.has(e.key) || (e.key === 'z' && !e.shiftKey)) && !e.ctrlKey && !e.metaKey && !e.altKey && !isGoKey(e) && !viewerOpen() && !isTypingTarget(e) && !emailOpen()
      && !(e.key === 'd' && !e.shiftKey && !keyOn('deleteRow')) && !e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) {
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'z') {
        // For the last e or d: not sent yet, it never goes; else its Undo, once Gmail has it.
        const at = late.map((k) => ROW_KEYS.has(k.key)).lastIndexOf(true);
        if (at >= 0) late.splice(at);
        else void until(() => !late, 2000).then(() => {
          const z = new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true, composed: true });
          replays.add(z);
          if (document.body.dispatchEvent(z)) sendPageKey('z', 'KeyZ', 90, false, 'body');
        });
        return dbg('key z → after the keys held before it');
      }
      late.push({ key: e.key, code: e.code, keyCode: e.keyCode, shift: e.shiftKey, bundle: keyOnScreen(), on: null });
      return dbg('key', e.key, '→ after the keys held before it');
    }
    if (pickOnItsWay() && !undo) return; // keyWaitsForCursor: after the label
    if (!snapshotUp() || !e.isTrusted || !(HOLD.has(e.key) || undo) || e.ctrlKey || e.metaKey || e.altKey || isGoKey(e) || viewerOpen()) return;
    if (isTypingTarget(e)) return;
    // Our panel's own keys. z isn't one: e, ← (now in the panel), z undid the e before in Gmail (Q293).
    if (!undo && e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
    if (e.key === 'd' && !e.shiftKey && !keyOn('deleteRow')) return; // Gmail's own d
    const onScreen = keyOnScreen();
    // z after an e Gmail doesn't know of yet: that one never goes.
    const at = undo ? heldOut() : -1;
    const last = undo && at < 0 && going.at(-1)?.bundle === onScreen ? going.pop() : at >= 0 ? ((held[at] as HeldKey).was ?? held[at]) : undefined;
    if (undo && !last) return;
    seen.add(e);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (undo) {
      // The cursor is on the email back: moves made since are not from there. One opened since: this one opens now, as after any z while reading.
      const since = held.slice(at + 1), reads = since.some(isOpening);
      held = held.filter((k, i) => i < at || (i > at && !moved(k) && !isOpening(k)));
      if (reads || since.some((k) => k.act === 'cursor')) held.push({ act: reads ? 'open' : 'cursor', id: (last as Out).id });
      cancelPreview();
      for (const id of idsOf(last as Out).reverse()) returnToSnapshot(id);
      if (last!.act === 'label') notePicks((last as Out).id, null);
      return dbg('key z → back on the copy, Gmail was not asked yet');
    }
    const act = e.key === 'e' ? 'archive' : e.key === 'd' || e.key === '#' ? 'delete' : null;
    // Not under Refresh or a label fill: their copy goes without asking (setBeforeSwap). A bundle picked during a fill has its own.
    const copyStays = (scanning.peek() || fillingLabel()) && !(fillingLabel() && pendingKey());
    if (act && onScreen && onScreen !== HOME_KEY && !copyStays && !inTrashOrSpam() && keyOn(act === 'archive' ? 'archiveRow' : 'deleteRow')) {
      const ticked = leaveTicked();
      if (ticked) {
        // The ticks are in it. An email clicked before them stays opened.
        held = held.filter((k) => !(k.act === 'tick' || ('key' in k && k.key === 'x')));
        held.push({ act, id: ticked[0]!, more: ticked.slice(1), bundle: onScreen });
        return dbg('key', e.key, '→', ticked.length, 'ticked rows leave the copy, Gmail does it once the list is in');
      }
      /*
       * Its last one too: the bundle goes, as with e there on Gmail's list. It
       * waited there for Gmail's list, 1-3s with nothing to see; a bundle picked
       * meanwhile and it was lost, and z undid the e before it (QA 2026-12-23, Q307).
       */
      // No row left there: none is meant (Gmail's cursor may be on one nobody saw).
      if (!leftOnSnapshot()) return dbg('key', e.key, '→ nothing left on the copy');
      const last = lastOnCopy(onScreen);
      const id = leaveSnapshot(undefined, !!last);
      if (id) {
        if (last) previewClear(last, act);
        // Opened there just before (a click, →): it goes, so it need not open. The replay ended with that, and it came back (Q214).
        const reading = !!document.querySelector(SPLIT_PANE) && held.some((k) => isOpening(k) && ('on' in k ? k.on : k.id) === id);
        held = held.filter((k) => !(isOpening(k) && ('on' in k ? k.on : k.id) === id));
        held.push({ act, id, bundle: onScreen, clicked: reading });
        // Reading goes on with the next one, as after any e on an open email: the pane stayed empty (QA 2026-12-22, Q249).
        const next = reading ? snapshotCursor() : null;
        if (next) held.push({ act: 'open', id: next });
        return dbg('key', e.key, '→ its row leaves the copy, Gmail does it once the list is in', id);
      }
    }
    const on = snapshotCursor();
    // Moves count every time: the copy's cursor moves with each press, and
    // with only 8 kept the cursor jumped back up when Gmail's list came in
    // (12 quick ↓ ended on row 7, live 2026-12-19, Q67). Other keys stay at 8.
    const move = e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k';
    if (held.length < (move ? 100 : 8)) held.push({ key: e.key, code: e.code, keyCode: e.keyCode, shift: e.shiftKey, bundle: onScreen, on });
    dbg('key', e.key, '→ held until the list loads');
    // Answer at once on the snapshot; Gmail's part runs when its list is in (replay).
    moveSnapshotCursor(e.key);
    // Under Refresh the row stays till the end: a second e is about the next one.
    if (ROW_KEYS.has(e.key) && scanning.peek()) moveSnapshotCursor('ArrowDown');
    if (e.key === 'x') pickOnSnapshot(null, 'tick');
    else if (e.key === 's') pickOnSnapshot(null, 'star');
  };
  /*
   * What left the copy leaves Gmail's list, still under the copy. One after
   * the other, so each has its own Undo, as with quick e's in the list.
   */
  let leaving = false;
  /**
   * An email clicked on the copy, and e: Gmail opens it first, as the user did,
   * then e goes on to the next one by itself. Archived from the list, the next
   * email opened just after Gmail offered its Undo, which took the offer away:
   * z did nothing (live 2026-12-22, 4 of 4, Q268). It isn't seen in the pane.
   */
  const outWhileOpen = async (row: HTMLElement, o: Out, rows: HTMLElement[]): Promise<boolean> => {
    dbg('copy: opened in Gmail first, then', o.act, o.id);
    // No email in it, it can have no height yet: not what splitPane finds.
    // Every one: Gmail keeps those of lists drawn before, hidden, and the first
    // found was one of them (the archived email flashed ~80ms, live 2026-12-22, Q278).
    const panes = [...document.querySelectorAll<HTMLElement>(SPLIT_PANE)];
    if (!panes.length) return false;
    const clip = (by: string) => panes.forEach((p) => (p.style.clipPath = by));
    const id = o.id.replace(/^#/, '');
    // (Not its opacity: the email's slide in runs over it.)
    clip('inset(100%)');
    try {
      cursorTo(rows, rows.indexOf(row));
      await until(() => row.classList.contains('btb'), 300);
      notePick(row);
      sendPageKey('o', 'KeyO', 79, false, 'body');
      if (!(await until(() => openThreadId() === id, 1500))) return false;
      // The pane has no height for a moment yet: no email open in it, the row was
      // not known as gone, and z brought the email back in Gmail only (CI 2026-12-22).
      await until(() => !!openEmailRow(), 400);
      noteListAction();
      if (!openRowOut('copy: ' + o.act)) {
        // (Gmail may have drawn it anew, as read.)
        const now = visibleRows().find((r) => rowId(r) === o.id && !isOut(r));
        if (now) rowsOut([now], true);
      }
      const send = () => (o.act === 'archive' ? sendPageKey('e', 'KeyE', 69, false, 'body') : sendPageKey('#', 'Digit3', 51, true, 'body'));
      // Gmail can keep the one before it ticked: this e was for that one again.
      if (!ticksOffFirst(send)) send();
      await until(() => emailOpen() && openThreadId() !== id, 1500);
      return true;
    } finally {
      clip('');
    }
  };
  /** Those Gmail has not been asked for yet: z takes the last of them back. */
  let going: Out[] = [];
  const leaveGmailsList = async (outs: Out[], cursor: string | null, opens = false) => {
    leaving = true;
    let clearing = false;
    going = [...outs];
    try {
      for (let o = going[0]; o; o = going[0]) {
        // It stays in `going` while we wait for its row: z then is for this one. Not seen there, z undid
        // the e before it in Gmail, another email (QA 2026-12-23, Q312).
        // Gmail can be drawing its list again after the one before: blank for a moment, and this one
        // was taken for gone, so its e was lost (QA 2026-12-23, Q309).
        if (!visibleRows().length) await until(() => going[0] !== o || visibleRows().length > 0, 1500);
        if (going[0] !== o) continue;
        if (o.more) {
          going.shift();
          const rows = visibleRows().filter((r) => !isOut(r));
          const all = rows.filter((r) => idsOf(o).includes(rowId(r) ?? ''));
          dbg('copy:', o.act, all.length, 'ticked in Gmail’s list');
          for (const r of rows) if (isTicked(r) !== all.includes(r)) pressBox(r);
          await until(() => all.every((r) => !r.isConnected || isTicked(r)), 600);
          // Never on fewer or others than the user ticked.
          if (!all.length || visibleRows().some((r) => !isOut(r) && isTicked(r) !== all.includes(r))) continue;
          noteListAction();
          rowsOut(all, true);
          if (o.act === 'archive') sendPageKey('e', 'KeyE', 69, false, 'body');
          else sendPageKey('#', 'Digit3', 51, true, 'body');
          await until(() => all.every((r) => !r.isConnected || r.style.display === 'none'), 900);
          continue;
        }
        const its = () => visibleRows().find((r) => rowId(r) === o.id && !isOut(r));
        // Just back by z, Gmail's search can have it a moment later (d, z, e: the e was lost, Q309).
        if (!its() && inboxRows.peek().some((r) => r.id === o.id)) await until(() => going[0] !== o || !!its() || keyOnScreen() !== o.bundle, 1500);
        if (going[0] !== o) continue;
        going.shift();
        const rows = visibleRows().filter((r) => !isOut(r));
        const row = its();
        if (!row) {
          dbg('copy: not in Gmail’s list any more', o.id);
          continue;
        }
        if (o.act === 'label') {
          dbg('copy: labels picked there, in Gmail’s list', o.id);
          await labelRow(row, o.id, o.picks!, !!o.leaves);
          continue;
        }
        if (rows.length === 1 && o.bundle === keyOnScreen() && !pendingKey()) {
          // The bundle's last one: as e there, once its list shows.
          clearing = true;
          const e = o.act === 'archive';
          held.unshift({ key: e ? 'e' : '#', code: e ? 'KeyE' : 'Digit3', keyCode: e ? 69 : 51, shift: !e, bundle: o.bundle, on: o.id, was: o }, ...going.splice(0));
          return;
        }
        if (opens && !going.length && o.clicked && !emailOpen() && (await outWhileOpen(row, o, rows))) return;
        dbg('copy:', o.act, 'in Gmail’s list', o.id);
        noteListAction();
        cursorTo(rows, rows.indexOf(row));
        await until(() => row.classList.contains('btb'), 300);
        rowOut(row, () => {
          if (row.classList.contains('btb')) sendPageKey('x', 'KeyX', 88, false, 'body');
          else pressBox(row);
          if (o.act === 'archive') sendPageKey('e', 'KeyE', 69, false, 'body');
          else sendPageKey('#', 'Digit3', 51, true, 'body');
        });
        await until(() => !row.isConnected || row.style.display === 'none', 900);
      }
      const rows = visibleRows().filter((r) => !isOut(r));
      const to = cursor ? rows.findIndex((r) => rowId(r) === cursor) : -1;
      if (to < 0 || rows[to]!.classList.contains('btb')) return;
      cursorTo(rows, to);
      await until(() => rows[to]!.classList.contains('btb'), 300);
    } finally {
      leftDone(outs.flatMap(idsOf));
      leaving = false;
      if (!clearing) endPreview();
      readSoon();
    }
  };
  /** Rows that left the copy of `bundle`, whose list Gmail has now: they go first. True when there is nothing (more) to do. */
  const outsGone = (bundle: string | null): boolean => {
    if (leaving) return false;
    // Another bundle is on screen now: its last one goes from the list, not as a clear.
    if (keyOnScreen() !== bundle || pendingKey()) held = held.map((k) => ('was' in k && k.was && k.bundle === bundle ? k.was : k));
    // Up to the first key that is about something else; moves in between end where the copy's cursor is.
    const n = held.findIndex((k) => !isOutAct(k) && !isMove(k));
    const first = held.slice(0, n < 0 ? held.length : n);
    const outs = first.filter(isOutAct).filter((o) => o.bundle === bundle);
    if (!outs.length) return true;
    // Its rows are ticked for a label fill: an archive in between took the label off for good.
    if (fillingLabel()) return false;
    const next = n < 0 ? null : held[n]!;
    // What was done since on another bundle's copy waits for that list (2026-12-22, Q196: it was thrown away).
    held = [...first.filter((k) => 'bundle' in k && k.bundle !== bundle), ...held.slice(first.length)];
    void leaveGmailsList(outs, next && 'on' in next ? next.on : snapshotCursor(), next?.act === 'open').then(() => {
      // Its last one, with no copy up to go: nothing else sends the key (Q309).
      if (held.length && !snapshotUp() && !pendingKey()) void replay();
    });
    return false;
  };
  /** l on the copy: the picker now, on the row the copy's cursor is on once Gmail's list is in. */
  const labelAhead = (): boolean => {
    const on = snapshotTarget();
    if (!on || (scanning.peek() && !fillingLabel()) || emailOpen()) return false;
    const bundle = keyOnScreen();
    const opened = openLabelPickerAhead(on, async (still) => {
      await until(() => !still() || (!snapshotUp() && !leaving && !fillingLabel() && !labelRowBusy() && !held.some((k) => 'act' in k && k.act === 'label')), 8000);
      if (!still() || keyOnScreen() !== bundle) return null;
      const row = visibleRows().find((r) => rowId(r) === on.id && !isOut(r));
      if (!row) return null;
      const rows = visibleRows();
      cursorTo(rows, rows.indexOf(row));
      await until(() => !still() || row.classList.contains('btb'), 300);
      return row;
    }, (picks, leaves) => {
      // Closed before Gmail's list is in. Another bundle is on screen, or its row can't leave the copy (the last one): the picker sees to it.
      if (!bundle || !snapshotUp() || keyOnScreen() !== bundle || (leaves && !leaveSnapshot(on.id))) return false;
      held.push({ act: 'label', id: on.id, bundle, picks, leaves });
      notePicks(on.id, picks);
      dbg('copy: labels picked there, kept until the list is in', on.id);
      return true;
    });
    // The moves only led there.
    if (opened && held.every(isMove)) held = [];
    return opened;
  };
  aheadOnCopy = labelAhead;
  /*
   * Keys pressed while those held go to Gmail's list, null when none are going. They went
   * ahead of them: e, e as the copy went, and the second archived the email the first was
   * for, which then found it gone. One e was lost (QA 2026-12-23, Q308).
   */
  let late: HeldKey[] | null = null;
  const replay = async () => {
    await replayHeld();
    while (late?.length) {
      held.push(...late.splice(0));
      // Another copy is up: they wait there.
      if (snapshotUp()) break;
      await replayHeld();
    }
    late = null;
    /*
     * An e from this bundle's copy, back on it by a click before Gmail had its list: no copy is up to
     * go, so nothing sent it (QA 2026-12-23, Q318).
     */
    const mine = () => !snapshotUp() && !pendingKey() && held.some((k) => isOutAct(k) && k.bundle === keyOnScreen());
    if (mine() && !visibleRows().length) void until(() => !mine() || visibleRows().length > 0, 8000).then((ok) => ok && mine() && !leaving && void replay());
  };
  /** An email opens: the keys from here on are for that. */
  const takeLate = () => {
    const keys = late ?? [];
    late = null;
    return keys;
  };
  const replayHeld = async () => {
    // A bundle clicked meanwhile shows its copy now; Gmail's list for these is still on its way.
    // So do keys pressed on that copy: → opened whatever Gmail had under it, and
    // the e's before it were lost, their rows back in the list (QA 2026-12-22, Q219).
    const copy = snapshotUp() ? document.getElementById('gb-snap') : null;
    const forCopy = (k: HeldKey | Pick) => ('bundle' in k ? k.bundle === keyOnScreen() : !!copy!.querySelector(`[data-thread-id="${CSS.escape(k.id)}"]`));
    // Nor with Gmail's list still blank: there and back quickly, the e's were lost there (QA 2026-12-22, Q235).
    // Nor before a z that is on its way in Gmail: there and back within ~0.1s, and that z was lost, or the e (Q265).
    const wait = pendingKey() || copy || undoWaits || undoing || !visibleRows().length ? held.filter((k) => isOutAct(k) || (!!copy && forCopy(k))) : [];
    const keys = held.filter((k) => !wait.includes(k));
    held = wait;
    /*
     * Another bundle picked before they went, and Gmail still has the list they were pressed on (a label
     * fill held them): what they opened stays closed, their e and d go from that list. The e went on to the
     * other bundle's first email (QA 2026-12-23, Q311).
     */
    const here = keyForHash();
    if (keyOnScreen() !== here) {
      const outs = keys.flatMap((k): Out[] => ('key' in k && ROW_KEYS.has(k.key) && k.on && k.bundle && k.bundle === here ? [k.was ?? { act: k.key === 'e' ? 'archive' : 'delete', id: k.on, bundle: k.bundle }] : []));
      // (During a fill nothing goes to Gmail: it has the fill's rows ticked.)
      if (outs.length || keys.some(isOpening) || fillingLabel()) {
        dbg('held keys: another bundle is on screen,', outs.length, 'go to the list they were on');
        held = [...outs, ...held];
        if (!fillingLabel()) readSoon();
        return;
      }
    }
    if (keys.length) dbg('replaying held keys', keys.map((k) => k.act ?? k.key).join(' '));
    for (const k of keys) {
      if (!visibleRows().length) return;
      if (isOutAct(k)) {
        if (k.bundle !== keyOnScreen()) {
          leftDone(idsOf(k));
          continue;
        }
        await leaveGmailsList([k], null);
        // The bundle's last one: its key now, the copy is gone.
        const first = held[0];
        if (first && 'key' in first && first.on === k.id) await pressAgain(held.shift() as HeldKey);
        endPreview();
        continue;
      }
      if (k.act) {
        // On its way, as after →: an e pressed before it was there did nothing (QA 2026-12-23, Q317).
        if (k.act === 'open' && document.querySelector(SPLIT_PANE)) openAsked = performance.now();
        await replayPick(k);
        if (k.act === 'open') return readingOn([...keys.slice(keys.indexOf(k) + 1), ...takeLate()]);
        continue;
      }
      /*
       * Gmail's list can have more than the copy had: a new email on top, and Gmail's cursor on
       * that. → on the copy opened it, and the e after archived it (QA 2026-12-23, Q311).
       */
      // From another bundle's copy.
      if (k.bundle !== keyOnScreen()) continue;
      if (k.on && !ROW_KEYS.has(k.key) && k === keys.find((x) => 'key' in x) && !(await cursorOnto(k.on)) && !isMove(k)) continue;
      if (AS_PRESSED.has(k.key)) {
        if (k.bundle !== keyOnScreen()) continue;
        await pressAgain(k);
        endPreview();
        continue;
      }
      if (k.key === 'ArrowDown' || k.key === 'ArrowUp') {
        noteCursorMove();
        stepCursor(k.key === 'ArrowDown' ? 1 : -1);
      } else if (k.key === 'ArrowRight' || k.key === 'Enter') {
        openCursorRow('body');
        return readingOn([...keys.slice(keys.indexOf(k) + 1), ...takeLate()]);
      } else sendPageKey(k.key, k.code, k.keyCode, k.shift, 'body');
    }
  };
  /**
   * An email opened on the copy, and more keys: they go on from it, once it
   * is open beside the list (→ then ↓ on the copy: the ↓ was lost, Q219). No
   * split: it covers the list they were meant for.
   */
  const readingOn = async (rest: (HeldKey | Pick | Out)[]) => {
    const more = rest.filter((k): k is HeldKey => 'key' in k && (MOVES.has(k.key) || ACTS.has(k.key)));
    if (!more.length || !(await until(emailOpen, 2500)) || !splitPane()) return;
    toWait(...more.map(({ key, code, keyCode }) => ({ key, code, keyCode })));
    dbg('the email is open: the keys after it', more.map((k) => k.key).join(' '));
    if (!waitTimer) waitForCursor(Date.now());
  };
  /** Gmail's cursor onto the email the copy's was on. False when it is not in Gmail's list. */
  const cursorOnto = async (id: string): Promise<boolean> => {
    const rows = visibleRows().filter((r) => !isOut(r));
    const to = rows.findIndex((r) => rowId(r) === id);
    if (to < 0) return dbg('a held key: its email is not in the list', id), false;
    if (rows[to]!.classList.contains('btb')) return true;
    cursorTo(rows, to);
    if (await until(() => rows[to]!.classList.contains('btb'), 300)) return true;
    return dbg('a held key: the cursor did not get there', id), false;
  };
  /** e, d, #, m, !, [ or ] held on the copy: on Gmail's list as the user's own key, on the same email. */
  const pressAgain = async (k: HeldKey) => {
    // Pressed after another one: Gmail's cursor has to come to the next row first.
    await until(() => !cursorSettling(), k.on ? 300 : 1500);
    if (ROW_KEYS.has(k.key) && k.on && !emailOpen() && !anyRowChecked() && !(await cursorOnto(k.on))) return;
    const ev = new KeyboardEvent('keydown', { key: k.key, code: k.code, shiftKey: k.shift, bubbles: true, cancelable: true, composed: true });
    replays.add(ev);
    // Claimed by us, or Gmail's own part (ticked rows): it takes only a key with a keyCode.
    if (!(cursorRow() ?? document.body).dispatchEvent(ev)) return;
    sendPageKey(k.key, k.code, k.keyCode, k.shift, 'body');
  };
  // Ticks made on the copy before any key: in Gmail's list before it shows.
  let ticking: { rows: HTMLElement[]; until: number } | null = null;
  // A z still waiting for its Undo goes first: it is for what left before them (Q265).
  setBeforeLeave(() => {
    // (A label just picked too: Gmail's menu is about the rows ticked in this list, Q322.)
    if (rowsOwed() || clearSending() || pickOnItsWay() || pickerClosing()) return false;
    const here = keyForHash();
    return (undoWaits || undoing) && held.some((k) => isOutAct(k) && k.bundle === here) ? false : outsGone(here);
  });
  onRowsOwedDone(readSoon);
  // (Also those on their way there now, and the last one's key: a bundle clicked in that moment lost them, Q309.)
  const owed = (k: HeldKey | Pick | Out, key: string | null) => (isOutAct(k) || ('was' in k && !!k.was)) && k.bundle === key;
  setOwes((key) => ((key === null || key === keyForHash()) && (rowsOwed() || leaving || clearSending() || pickOnItsWay() || pickerClosing())) || held.some((k) => owed(k, key ?? keyForHash())));
  setBeforeSwap(() => {
    if (!outsGone(keyForHash())) return false;
    if (!ticking) {
      const n = held.findIndex((k) => k.act !== 'tick');
      const ticks = held.splice(0, n < 0 ? held.length : n) as Pick[];
      if (!ticks.length) return true;
      const ids = ticks.map((t) => t.id);
      // Twice on one row is none.
      const rows = visibleRows().filter((r) => ids.filter((id) => id === rowId(r)).length % 2 === 1);
      dbg('copy: ticked in Gmail’s list before it shows', rows.length);
      for (const r of rows) if (!isTicked(r)) pressBox(r);
      ticking = { rows, until: Date.now() + 600 };
      setTimeout(readSoon, 620);
    }
    if (Date.now() < ticking.until && !ticking.rows.every((r) => !r.isConnected || isTicked(r))) return false;
    // One it didn't take goes with the keys, after the copy (replayPick).
    held.unshift(...ticking.rows.filter((r) => r.isConnected && !isTicked(r)).map((r): Pick => ({ id: rowId(r) ?? '', act: 'tick' })));
    ticking = null;
    return true;
  });
  const offSwap = onSwap(() => {
    if (held.length) late ??= [];
    setTimeout(() => void replay(), 0);
  });
  const stopCopyPick = installCopyPick(
    (p) => (held = addPick(held, p)),
    (id, act) => {
      const bundle = keyOnScreen();
      const last = lastOnCopy(bundle);
      if (!bundle || !leaveSnapshot(id, !!last)) return;
      if (last) previewClear(last, act);
      // Before anything held about other rows: the ticks there are not for it.
      const n = held.findIndex((k) => !isOutAct(k) && !isMove(k));
      held.splice(n < 0 ? held.length : n, 0, { act, id, bundle });
      dbg('copy: its button', act, id, 'kept until the list is in');
    },
  );
  const stopStaleFocus = installStaleFocusGuard();
  const stopJumpGlide = installJumpGlide();
  /*
   * While Refresh reads the inbox pages, or a label is being filled in, the
   * list on screen is hidden and is not the one the user sees: Gmail's keys
   * would act on mail they can't see (e on inbox page 2, say), and our panel
   * keys would navigate away mid-read (QA 2026-12-11). Drop shortcut keys
   * until it is done; it takes a few seconds and shows a note.
   */
  const PANEL_MOVES = new Set(['ArrowUp', 'ArrowDown', 'j', 'k', 'Home', 'End']);
  /*
   * Gmail's own split list still takes ↓ ↑ pressed in its attachment viewer:
   * the email behind the viewer changed to the next one and was marked read,
   * while the viewer scrolled its page (live 2026-12-19). Stop those keys at
   * the viewer, after the viewer's own handling. (j k: lib/keys/viewerKeys.)
   */
  const onViewerKey = (e: KeyboardEvent) => {
    if (!e.isTrusted || !VIEWER_STEP.has(e.key) || e.ctrlKey || e.metaKey || e.altKey || !viewerOpen()) return;
    const viewer = e.composedPath().find((n): n is HTMLElement => n instanceof HTMLElement && n.matches('[role="dialog"].aLF-aPX'));
    if (!viewer) return;
    const stop = (ev: Event) => {
      if (ev === e) ev.stopPropagation();
    };
    viewer.addEventListener('keydown', stop);
    setTimeout(() => viewer.removeEventListener('keydown', stop), 0);
  };
  window.addEventListener('keydown', onViewerKey, true);

  const onBusy = (e: KeyboardEvent) => {
    if (!scanning.peek() || !e.isTrusted || e.ctrlKey || e.metaKey || e.altKey || isGoKey(e)) return;
    // A fill has Gmail's label menu open, out of sight, with focus in its
    // filter box: a key typed then would land there (and Esc would close it).
    const inFillMenu = fillingLabel() && e.composedPath().some((n) => n instanceof HTMLElement && n.matches('body > div[role="menu"].J-M'));
    if (!inFillMenu) {
      if (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Escape' || e.key.startsWith('F')) return;
      if (isTypingTarget(e)) return;
    }
    if (fillingLabel() && e.key === 'l' && !e.shiftKey && keyOn('label')) {
      seen.add(e);
      e.preventDefault();
      e.stopImmediatePropagation();
      if (snapshotUp() && labelAhead()) return dbg('key l → label picker on the copy, during a fill');
      /*
       * The label picker opens once the fill is done, on the row under the cursor. What is typed till then
       * is for it: it went to the list, and the e's of a label's name archived emails (QA 2026-12-23, Q320).
       */
      let off = false;
      pickerDue(() => (off = true));
      void fillDone().then(() => {
        if (off) return;
        const row = emailOpen() ? null : ensureCursorRow();
        if ((!row && !emailOpen()) || !openLabelPicker(row)) pickerNotDue();
      });
      dbg('key l → label picker after the fill');
      return;
    }
    /*
     * A label fill takes under a second and happens out of sight (QA
     * 2026-12-14: keys pressed then were lost). Keys for the list wait on
     * the copy of it (onHold) and run after; in the panel a bundle picked
     * shows at once and Gmail goes there after. While the label is off too:
     * nothing goes to Gmail till the fill is done, and an e right then was
     * lost (film, QA 2026-12-23, Q302).
     */
    /*
     * Refresh: moving through the panel's bundles stops the read and shows
     * the bundle, as a click does (QA 2026-12-14, D19: they were dropped).
     */
    if (!fillingLabel() && PANEL_MOVES.has(e.key) && e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
    // For what was done on the copy: nothing of Gmail's (a bundle clicked during a fill, an email there, e, ← and z were lost, Q294).
    if (!inFillMenu && fillingLabel() && snapshotUp() && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && ((e.key === 'z' && heldOut() >= 0) || (CLOSES.has(e.key) && held.some(isOpening)))) return;
    if (fillingLabel()) {
      if (e.composedPath().some((n) => n instanceof HTMLElement && n.dataset.gbHost !== undefined)) return;
      if (snapshotUp() && HOLD.has(e.key) && !((e.key === 'D' || e.key === 'E') && !e.shiftKey)) return;
    }
    seen.add(e);
    e.preventDefault();
    e.stopImmediatePropagation();
    dbg('key', e.key, '→ dropped: bundles are refreshing');
  };
  // Any other key drops the keys waiting for Gmail's cursor (e, d, l and moves go through onCapture).
  const onOtherKey = (e: KeyboardEvent) => {
    if (e.key === 'z' && waiting.length && e.isTrusted && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // e, e, z before the second e has reached Gmail: that one never goes. The z dropped it and undid the first as well (Q198).
      let at = waiting.length - 1;
      // Nor what an → or ← meanwhile was for (e, →, z: the z was lost, the e stood, Q233).
      while (at >= 0 && (MOVES.has(waiting[at]!.key) || MARKS.has(waiting[at]!.key) || OPENS.has(waiting[at]!.key) || CLOSES.has(waiting[at]!.key))) at--;
      if (at >= 0 && waiting[at]!.key !== 'l') {
        e.preventDefault();
        e.stopImmediatePropagation();
        waiting.length = at;
        return dbg('key z → the one waiting for Gmail’s cursor never goes');
      }
    }
    // (Those that wait too, or drop them themselves: onCapture.)
    if (!['e', 'd', 'l', 'x', 's', 'j', 'k', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Escape'].includes(e.key) || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) dropWaiting(e);
  };
  window.addEventListener('keydown', onOtherKey, true);
  window.addEventListener('keydown', onBusy, true);
  window.addEventListener('keydown', onHold, true);
  window.addEventListener('keydown', onCapture, true);

  /*
   * Gmail's Undo: z, or the Undo link in its toast. Gmail undoes only while
   * its toast offers Undo, and then the toast changes ("Action undone"). A z
   * after the toast had gone did nothing in Gmail, but the panel brought the
   * bundle back, and that mismatch led on to a label fill that lost a label
   * (QA 2026-12-14, D31). So put things back only once Gmail did.
   */
  /** A z is waiting for Gmail to offer Undo. */
  let undoWaits = false;
  /** Gmail was told to undo, and hasn't yet. */
  let undoing = false;
  setUndoBusy(() => undoWaits || undoing);
  /** What waited for that z, with no copy up to take it along. */
  const goOnAfterUndo = () => {
    if (!undoWaits && !undoing && !snapshotUp() && !pendingKey() && held.some(isOutAct)) void replay();
  };
  const undoPressed = (early?: { ids: string[]; done: (undone: boolean) => void }, before = undoToast()) => {
    if (!before) {
      early?.done(false);
      dbg('undo: Gmail offers no Undo, nothing put back');
      return;
    }
    const t0 = Date.now();
    settleUndo(before);
    const kept = restoreRows(); // Gmail brings back the same row elements
    // Not one that never left the list (Home keeps an archived row): Gmail may draw it anew, but it isn't coming back.
    const here = archiveRemovesRow() ? [] : visibleRows().map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id'));
    backInWhenGmailAdds([...droppedIds(), ...labelUndoIds()].filter((id) => !here.includes(id)));
    untickOnReturn();
    // (Not in this frame: Gmail has not had the key yet, and the copy just put up would be measured again.)
    undoing = true;
    void new Promise((r) => setTimeout(r, 16)).then(() => until(() => undoToast() !== before, 2000)).then((done) => {
      undoing = false;
      if (!done) {
        early?.done(false);
        goOnAfterUndo();
        return dbg('undo: Gmail did not undo, nothing put back');
      }
      dbg('undo: Gmail undid it after', Date.now() - t0, 'ms');
      // The last thing done was taking a bundle's label off (the l picker): it goes back on (QA Q33).
      const clearing = noteUndoneNow();
      let ids = undoLabelChange() ?? restoreDropped();
      if (!ids.length) ids = clearing;
      // Gmail's list was not read without them yet (it is under the copy): they never left ours.
      // With no copy put up for it, what was last asked for says which (a slow page, CI 2026-12-22).
      if (!ids.length) ids = early?.ids ?? undoRows()?.ids ?? [];
      // A cleared bundle comes back on screen; a row comes back into its list.
      if (!backToCleared()) bringBackAfterUndo(ids, kept);
      noteUndone();
      // The search has the copy by now; without one it goes.
      if (early) setTimeout(() => early.done(true), 400);
      setTimeout(goOnAfterUndo, 420);
    });
  };
  const onUndoKey = (e: KeyboardEvent) => {
    if (e.key === 'z' && (e.isTrusted || replays.has(e)) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !isTypingTarget(e)) {
      stayOnBundle();
      if (bringBackAhead()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return dbg('key z → the last e had not gone to Gmail yet: its row is back');
      }
      const come = undoOnItsWay();
      if (undoWaits || leaving || come) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (undoWaits) return dbg('key z → one is waiting for Gmail’s Undo already');
        dbg('key z → waits for Gmail to offer Undo');
        undoWaits = true;
        const early = leaving ? null : showBackEarly();
        const askedThen = undoAskedAt();
        void (async () => {
          await until(() => !leaving, 3000);
          // Gmail got the last e only now: its offer, not the one still to come for the e before it (that email came back instead, Q269).
          const offered = undoAskedAt() === askedThen ? (come ?? undoOnItsWay()) : undoOnItsWay();
          const about = undoAskedAt();
          // None came: the one on screen is for something before it, never that one.
          // Nor for something done since: z, another bundle at once (Gmail then never
          // offers it) and an e there, and z took that e back 2s later (QA 2026-12-22, Q245).
          // (A fill's toast just before it lets go of the look a moment after this one came.)
          if ((offered && !(await until(offered, UNDO_OFFER_MS))) || undoAskedAt() !== about || !undoToast() || !(await until(() => !labelToastHidden(), 300))) {
            early?.done(false);
            return dbg('undo: Gmail offers no Undo, nothing put back');
          }
          undoPressed(early ?? undefined);
          sendPageKey('z', 'KeyZ', 90, false, 'body');
        })().finally(() => {
          undoWaits = false;
          goOnAfterUndo();
        });
        return;
      }
      // The toast on offer is a label fill's, hidden: its Undo would take the label off again.
      if (labelToastHidden()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        dbg('key z → dropped: the Undo on offer is a label fill');
        return;
      }
      // Back at once, on a copy with the cursor on it: until Gmail had undone it (0.15-0.3s)
      // an e went to the row the cursor was still on, the one below (Q231).
      // (Its toast read first: after the copy it had the whole page styled again, ~60ms in a long bundle, Q252.)
      const toast = undoToast();
      const early = (!anyRowChecked() && undoIsForLast() && showBackEarly()) || undefined;
      undoPressed(early, toast);
      if (!early) return;
      // The copy with the email back on screen first, then Gmail.
      e.preventDefault();
      e.stopPropagation();
      afterPaint(() => sendPageKey('z', 'KeyZ', 90, false, 'body'));
    }
  };
  const onUndoClick = (e: MouseEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('#link_undo') || (t?.closest('[role="alert"]') && t.textContent?.trim() === 'Undo')) undoPressed();
  };
  window.addEventListener('keydown', onUndoKey, true);
  document.addEventListener('click', onUndoClick, true);

  /*
   * Gmail's own Archive and Delete: the buttons on a row under the mouse, its
   * list toolbar's buttons with rows ticked, its right-click menu. In a bundle (a Gmail search)
   * Gmail kept the rows on screen ~0.9s, then they popped out (QA Q20,
   * 2026-12-18), while e and d slide a row out at once. Gmail still does the
   * work; the rows leave the same way as on e.
   */
  // The row whose Snooze button opened Gmail's snooze menu (it ticks nothing).
  let snoozeRow: { row: HTMLElement; at: number } | null = null;
  let snoozeUpAt = -1e9;
  const snoozePicked = (when: Element) => {
    const from = snoozeRow && performance.now() - snoozeRow.at < 60_000 ? snoozeRow.row : null;
    snoozeRow = null;
    if (when.getAttribute('aria-disabled') === 'true' || when.querySelector('.bsJ')) return;
    noteListAction();
    if (from) {
      if (!from.isConnected || isOut(from) || from.closest('#gb-snap') || !from.closest('div[role="main"]')) return;
      if (!archiveRemovesRow() || inTrashOrSpam() || anyRowChecked()) return;
      if (lastLeft(from)) return moveOnOnceEmpty([from]);
      noteRowButton(rowId(from));
      dbg('row snoozed → row slides out');
      rowsOut([from]);
      return;
    }
    if (!emailOpen()) return tickedOut('snooze');
    // The open email's own Snooze: Gmail shows the next one, as on e (live 2026-12-18: no motion, pane blank ~70ms).
    if (openRowOut('snooze')) followNext(1, false);
  };
  /*
   * A click on a label's name in Label as (not its box) applies that one
   * change at once and closes the menu, no Apply (live 2026-12-22, Q147:
   * open email, Null's name clicked: the row stayed 0.8s, then popped and
   * the row below jumped a row). Gmail does it on the mouseup: by the click
   * its box already shows the new state and the menu is hidden, so the state
   * is read here, before Gmail has it. A box only toggles: the menu stays.
   */
  const onLabelNameUp = (e: MouseEvent) => {
    if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const box = e.target instanceof Element ? e.target.closest<HTMLElement>('div[role="menu"] [role="menuitemcheckbox"]') : null;
    const boxMenu = box?.closest<HTMLElement>('div[role="menu"]');
    if (!box || !boxMenu || box.getAttribute('aria-disabled') === 'true') return;
    const name = box.getAttribute('title');
    const was = box.getAttribute('aria-checked');
    if (!name || (was !== 'true' && was !== 'false')) return;
    const ids = labelMenuIds();
    const t0 = performance.now();
    const look = () => {
      if (shownPopup(boxMenu)) {
        if (performance.now() - t0 < 120) setTimeout(look, 10);
        return;
      }
      labelMenuApplied(ids, [[name, was !== 'true']], 'label name');
    };
    setTimeout(look, 0);
  };
  const onSnoozeUp = (e: MouseEvent) => {
    if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target instanceof Element ? e.target : null;
    const when = t?.closest('div[role="menu"].brx [role="menuitem"]');
    if (!when) return;
    snoozeUpAt = performance.now();
    snoozePicked(when);
  };
  // The snooze menu by keyboard (b, ↓, Enter): the same as a pick by mouse
  // (live 2026-12-18, Q41: the row stayed 1.8s, the pane blanked with no motion).
  // Gmail focuses the menu and marks the highlighted time with .J-N-JT.
  const onSnoozeKey = (e: KeyboardEvent) => {
    if (!e.isTrusted || (e.key !== 'Enter' && e.key !== ' ') || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target instanceof Element ? e.target : null;
    const menu = t?.closest('div[role="menu"].brx');
    const when = menu?.querySelector('[role="menuitem"].J-N-JT');
    if (when) snoozePicked(when);
  };
  /*
   * The same while another email is read in the right split: that one stays, and the row leaves at once
   * as with its own button. It stood there ~2s, then it was gone with no motion (live 2026-12-23, Q314).
   */
  let menuRow: { row: HTMLElement; at: number } | null = null;
  const onRowMenu = (e: MouseEvent) => {
    const row = e.isTrusted && e.target instanceof Element ? e.target.closest<HTMLElement>('div[role="main"] tr.zA') : null;
    menuRow = row && !row.closest('#gb-snap') ? { row, at: performance.now() } : null;
  };
  const menuRowOut = (what: string) => {
    const row = menuRow && performance.now() - menuRow.at < 60_000 ? menuRow.row : null;
    menuRow = null;
    if (!row?.isConnected || isOut(row) || !splitPane() || !archiveRemovesRow() || inTrashOrSpam()) return;
    // The open one: Gmail goes on from it itself. Several ticked: all of them go.
    const ticked = visibleRows().filter((r) => !isOut(r) && isTicked(r));
    const rows = ticked.includes(row) ? ticked : [row];
    if (rows.some((r) => rowId(r) === openThreadId())) return;
    if (rows.length >= visibleRows().filter((r) => !isOut(r)).length) return moveOnOnceEmpty(rows);
    for (const r of rows) noteRowButton(rowId(r));
    dbg('row menu', what, 'while reading →', rows.length, 'row slides out');
    rowsOut(rows);
  };
  const onRowButton = (e: MouseEvent) => {
    if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target instanceof Element ? e.target : null;
    /*
     * Snooze: a row's Snooze button, the toolbar's on ticked rows or the open
     * email's own, then a time in Gmail's snooze menu (div.brx). In a bundle
     * Gmail kept the row ~1.8s and then it popped out (QA Q31, live
     * 2026-12-18). It leaves at once, as on Archive. "Pick date & time"
     * (its item has the .bsJ icon) opens a dialog first: left to Gmail.
     */
    const snz = t?.closest('li.bqX.brv');
    if (snz) {
      const row = snz.closest<HTMLElement>('tr.zA');
      snoozeRow = row ? { row, at: performance.now() } : null;
      return;
    }
    const when = t?.closest('div[role="menu"].brx [role="menuitem"]');
    if (when) {
      // Gmail acts on the mouseup and takes its menu away, so a click
      // seldom follows (live 2026-12-18): onSnoozeUp has done it then.
      if (performance.now() - snoozeUpAt < 600) return;
      snoozePicked(when);
      return;
    }
    /*
     * The x on a label chip of the open email: Gmail takes that label off at
     * once and keeps the email open. Off the bundle's own label, or off
     * Inbox, the row stayed in the list 0.9-1.4s and then popped out (live
     * 2026-12-22, QA Q162). It leaves now, as from the Labels menu.
     */
    const chipX = t?.closest<HTMLElement>('.Nu.S3 .hO[data-name]');
    if (chipX) {
      const name = chipX.dataset.name!;
      const id = openThreadId();
      if (!isInboxName(name) && id) noteLabelMenu(['#' + id], [[name, false]]);
      const label = bundles.peek().find((b) => b.key === activeKey.peek())?.label;
      if (name === label || isInboxName(name)) openRowOut('email chip, ' + name + ' off', true);
      return;
    }
    const btn = t?.closest('li.bqX.brq, li.bqX.bru');
    if (btn) {
      const row = btn.closest<HTMLElement>('tr.zA');
      if (!row || isOut(row) || row.closest('#gb-snap') || !row.closest('div[role="main"]')) return;
      noteListAction();
      if (!archiveRemovesRow() || inTrashOrSpam() || anyRowChecked()) return;
      if (lastLeft(row)) return moveOnOnceEmpty([row]);
      noteRowButton(rowId(row));
      dbg('row button', btn.classList.contains('brq') ? 'archive' : 'delete', '→ row slides out');
      rowsOut([row]);
      return;
    }
    // Archive / Delete on the open email's own toolbar (right split): as e and # there (QA Q30).
    // Report spam (act 9) too, as ! (Q40).
    const ACT_NAME: Record<string, string> = { '7': 'archive', '9': 'spam', '10': 'delete' };
    const mine = t?.closest('div[gh="mtb"] [act="7"], div[gh="mtb"] [act="9"], div[gh="mtb"] [act="10"]');
    if (mine) {
      if (mine.getAttribute('aria-disabled') === 'true') return;
      noteListAction();
      // With no email open, Gmail's list toolbar carries gh="mtb" too (vertical split, live
      // 2026-12-22): its Archive acts on the ticked rows, as the [gh=tm] one does (Q145).
      if (!emailOpen()) return mine.closest('#gb-lp-tb') ? undefined : tickedOut('toolbar ' + ACT_NAME[mine.getAttribute('act') ?? '']);
      if (!inTrashOrSpam() && openRowOut('email toolbar ' + ACT_NAME[mine.getAttribute('act') ?? ''])) followNext(1, false);
      return;
    }
    const bar = t?.closest('div[gh="tm"] [act="7"], div[gh="tm"] [act="9"], div[gh="tm"] [act="10"]');
    if (bar && !bar.closest('#gb-lp-tb')) noteListAction();
    if (bar && !bar.closest('#gb-lp-tb')) return tickedOut('toolbar ' + ACT_NAME[bar.getAttribute('act') ?? '']);
    // Archive or Delete in Gmail's right-click menu on a row (the row is ticked
    // by the right-click): the same 1s wait, then a pop (live 2026-12-18, Q27).
    // Known by their icons, Archive .aDD and Delete .aDF, not by words.
    const item = t?.closest('[role="menuitem"]');
    const icon = item?.getAttribute('aria-disabled') === 'true' ? null : item?.querySelector('.aDD, .aDF');
    if (icon) noteListAction();
    if (icon && emailOpen()) return menuRowOut(icon.classList.contains('aDD') ? 'archive' : 'delete');
    if (icon) return tickedOut('menu ' + (icon.classList.contains('aDD') ? 'archive' : 'delete'));
    // Mute, in the right-click menu (icon .aDE.s1) or the list toolbar's More
    // menu (icon .vObQUe): out of the inbox as Archive (live 2026-12-18, Q40).
    if (item?.getAttribute('aria-disabled') !== 'true' && item?.querySelector('.aDE.s1, .vObQUe')) {
      noteListAction();
      // The open email's own More menu (right split): Gmail shows the next
      // email, as on m (live 2026-12-18, Q45: pane blank ~55ms, row stayed 1s).
      if (emailOpen() && !anyRowChecked()) {
        if (openRowOut('email menu mute')) followNext(1, false);
        return;
      }
      return tickedOut('menu mute');
    }
    /*
     * Gmail's Move to (a label: out of the inbox) and Label as with the
     * bundle's own label unticked, then Apply: the rows leave the bundle,
     * and Gmail kept them ~0.8s before they popped out (live 2026-12-18,
     * Q39). Move to (it has a search box) lists labels as items with act
     * 76 and their path as title, the inbox tabs too (those stay in the
     * inbox), then Spam (act 9) and Trash (act 10). Label as lists them as
     * checkboxes; its Apply is the div.J-JK with no act (Create new and
     * Manage labels have one).
     */
    const menu = item?.closest('div[role="menu"]');
    if (!item || !menu || item.getAttribute('aria-disabled') === 'true') return;
    const act = item.getAttribute('act');
    if (menu.querySelector('input') && menu.querySelector('[role="menuitem"][act="76"]')) {
      const tab = act === '76' && INBOX_TABS.has(item.getAttribute('title') ?? '');
      if ((act === '76' && !tab) || act === '9' || act === '10') tickedOut('menu move to');
      return;
    }
    if (!item.classList.contains('J-JK') || act !== null) return;
    const boxes = [...menu.querySelectorAll('[role="menuitemcheckbox"]')];
    if (!boxes.length) return;
    const states = boxes.flatMap((c): [string, boolean][] => {
      const name = c.getAttribute('title');
      const st = c.getAttribute('aria-checked');
      return name && (st === 'true' || st === 'false') ? [[name, st === 'true']] : [];
    });
    labelMenuApplied(labelMenuIds(), states, 'label as');
  };
  const openThreadId = () => document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id') ?? null;
  /** The conversations Gmail's Label as acts on: the open email, else the ticked rows. */
  const labelMenuIds = (): string[] => {
    const open = emailOpen() && !anyRowChecked() ? openThreadId() : null;
    return open
      ? ['#' + open]
      : visibleRows()
          .filter((r) => r.querySelector('[role="checkbox"][aria-checked="true"]'))
          .map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id'))
          .filter((x): x is string => !!x);
  };
  /** Gmail applied Label as with these label states: note them; off the bundle's own label, the rows leave. */
  const labelMenuApplied = (ids: string[], states: [string, boolean][], how: string) => {
    if (ids.length) noteLabelMenu(ids, states);
    const label = bundles.peek().find((b) => b.key === activeKey.peek())?.label;
    if (!label || !states.some(([n, on]) => n === label && !on)) return;
    // The open email's own Labels menu (right split): Gmail keeps the email
    // open and its row popped out ~0.86s later (live 2026-12-18, Q44). The
    // row leaves now; the email stays, as Gmail leaves it.
    if (emailOpen() && !anyRowChecked()) {
      openRowOut('email ' + how + ', ' + label + ' off', true);
      return;
    }
    tickedOut('menu ' + how + ', ' + label + ' off');
  };
  document.addEventListener('click', onRowButton, true);
  document.addEventListener('contextmenu', onRowMenu, true);
  document.addEventListener('mouseup', onSnoozeUp, true);
  document.addEventListener('mouseup', onLabelNameUp, true);
  window.addEventListener('keydown', onSnoozeKey, true);

  // Bubble phase only, so Gmail's own handlers run first. Document as well as
  // window, in case Gmail stops propagation at the document.
  document.addEventListener('keydown', onKey, false);
  window.addEventListener('keydown', onKey, false);
  return () => {
    offSwap();
    setBeforeSwap(null);
    setBeforeLeave(null);
    setOwes(null);
    onRowsOwedDone(null);
    stopCopyPick();
    stopStaleFocus();
    stopJumpGlide();
    stopHold();
    stopReplyDrafts();
    window.removeEventListener('keydown', onBusy, true);
    window.removeEventListener('keydown', onViewerKey, true);
    window.removeEventListener('keydown', onHold, true);
    window.removeEventListener('keydown', onOtherKey, true);
    window.removeEventListener('keydown', onCapture, true);
    waiting.length = 0;
    window.removeEventListener('keydown', onUndoKey, true);
    document.removeEventListener('click', onUndoClick, true);
    document.removeEventListener('click', onRowButton, true);
    document.removeEventListener('contextmenu', onRowMenu, true);
    document.removeEventListener('mouseup', onSnoozeUp, true);
    document.removeEventListener('mouseup', onLabelNameUp, true);
    window.removeEventListener('keydown', onSnoozeKey, true);
    document.removeEventListener('keydown', onKey, false);
    window.removeEventListener('keydown', onKey, false);
  };
}
