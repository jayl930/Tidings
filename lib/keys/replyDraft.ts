/**
 * Gmail's u while the open email has a reply or forward box (div.M9) whose
 * draft Gmail has not saved opens an empty New Message window and leaves the
 * email open (live 2026-12-19, Q58). Two ways to get there:
 * - typing in the box, then ← / Esc before its status line (span.oG) shows
 *   "Draft saved" (~2s after the last key): we wait for the save, then close;
 * - a box just opened with r / a / f (or Gmail's Reply / Forward buttons) and
 *   nothing typed: Gmail never saves it, so we take it away with its own
 *   Discard button (nothing of the user's is in it), then close.
 * A box that holds a saved draft (Gmail opens it with the email) closes
 * with u as usual and is never discarded.
 */

import { readerRoot } from '../gmail-dom/reader';
import { dbg } from '../debug';

const EDITOR = '.M9 [contenteditable="true"]';
/** The reply box's editor under the open email (a compose window, role=dialog, is not one). */
const replyEditor = () => [...document.querySelectorAll(EDITOR)].find((e) => !e.closest('[role=dialog]')) ?? null;

let dirty = false;
let watch: MutationObserver | null = null;
/**
 * The email whose reply box the user opened just now (r / a / f or a Reply /
 * Forward button), and whether they typed in it. By the email, not the
 * editor: Gmail redraws the box. Only the user's own typing counts: Gmail
 * fires input events of its own as a box opens (live 2026-12-19).
 */
let newBoxFor: string | null = null;
let typed = false;
const openId = () => readerRoot()?.querySelector<HTMLElement>('h2.hP')?.dataset.threadPermId ?? null;

const DISCARD = '[aria-label^="Discard"], [data-tooltip^="Discard"], .oh.J-Z-I';
/**
 * The compose around a reply box's editor: the nearest ancestor holding its
 * Discard button (12 levels up live, a tbody in div.M9). Not by its status
 * line: Gmail draws span.oG only once it first saves (live 2026-12-19).
 */
function composeOf(el: Element): HTMLElement | null {
  for (let n = el.parentElement, i = 0; n && n !== document.body && i < 20; n = n.parentElement, i++) {
    if (n.querySelector(DISCARD)) return n;
  }
  return el.closest<HTMLElement>('.M9');
}

const saving = (t: string) => /(\u2026|\.\.\.)$/.test(t);

/**
 * When the user last pressed a key, pasted, dropped or ended an IME word in a reply box. Gmail fills
 * a box it opens with execCommand, whose input events are trusted too (a forward box in no-split,
 * live 2026-12-19), so only input right after one of these is the user's own typing. In the box:
 * the r / f that opened it was pressed on the page.
 */
let lastUserEdit = -Infinity;
const onUserEdit = (e: Event) => {
  const t = e.target;
  if (e.isTrusted && t instanceof Element && t.closest('.M9')) lastUserEdit = performance.now();
};
const USER_EDITS = ['keydown', 'paste', 'drop', 'cut', 'compositionend'] as const;

function onInput(e: Event) {
  const t = e.target;
  if (!e.isTrusted || !(t instanceof HTMLElement) || !t.closest('.M9') || t.closest('[role=dialog]')) return;
  if (performance.now() - lastUserEdit > 500) return;
  // The whole div.M9: its status line sits outside the part holding the editor and Discard (2 levels above it, live 2026-12-19).
  const box = t.closest<HTMLElement>('.M9');
  if (!box) return;
  typed = true;
  dirty = true;
  watch?.disconnect();
  // A save shows as its status line (span.oG, drawn at the first save) reading a text that is not "…saving…".
  watch = new MutationObserver(() => {
    const text = box.querySelector('span.oG')?.textContent?.trim() ?? '';
    if (!text || saving(text)) return;
    dirty = false;
    watch?.disconnect();
    watch = null;
  });
  watch.observe(box, { subtree: true, childList: true, characterData: true });
}

let arming: number | undefined;
/** A reply box may be on its way: mark the one that shows within 2s as the user's new one. */
function arm() {
  // A box already there is a saved draft Gmail opened with the email: whatever shows next may be it.
  if (replyEditor()) return;
  const id = openId();
  if (!id) return;
  clearInterval(arming);
  const until = performance.now() + 2000;
  arming = window.setInterval(() => {
    const ed = replyEditor();
    if (ed && openId() === id) {
      newBoxFor = id;
      typed = false;
      dbg('reply box: new and empty, on', id);
    }
    if (ed || performance.now() > until) clearInterval(arming);
  }, 30);
}

function onKey(e: KeyboardEvent) {
  // r, a, f: Gmail's reply, reply all, forward under the email (Shift opens them in a window).
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !e.isTrusted || !/^[raf]$/.test(e.key)) return;
  const t = e.target;
  if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  arm();
}

const REPLY_LABEL = /^(reply|forward|답장|전달)/i;
function onClick(e: MouseEvent) {
  const t = e.target instanceof Element ? e.target : null;
  if (!t || !e.isTrusted) return;
  // Gmail's Reply / Reply all / Forward buttons under the email (span.ams), and the reply arrow in its header.
  const b = t.closest('.ams, [role=button][aria-label], [role=button][data-tooltip]');
  if (!b) return;
  if (!b.classList.contains('ams') && !REPLY_LABEL.test(b.getAttribute('aria-label') ?? b.getAttribute('data-tooltip') ?? '')) return;
  arm();
}

export function trackReplyDrafts(): () => void {
  for (const type of USER_EDITS) window.addEventListener(type, onUserEdit, true);
  document.addEventListener('input', onInput, true);
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('click', onClick, true);
  return () => {
    for (const type of USER_EDITS) window.removeEventListener(type, onUserEdit, true);
    document.removeEventListener('input', onInput, true);
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('click', onClick, true);
    clearInterval(arming);
    forget();
  };
}

/** The reply box went (sent, discarded, or the email closed): nothing left to save. */
function forget() {
  dirty = false;
  watch?.disconnect();
  watch = null;
  newBoxFor = null;
  typed = false;
}

/** The reply box under the open email has typing Gmail has not saved yet. */
export function replyUnsaved(): boolean {
  if (!dirty) return false;
  if (!replyEditor()) forget();
  return dirty;
}

/** The user's own new reply box with nothing typed: Gmail's Discard button in it, if so. */
function emptyNewBoxDiscard(): HTMLElement | null {
  const ed = replyEditor();
  if (!ed) {
    forget();
    return null;
  }
  if (typed || !newBoxFor || newBoxFor !== openId()) return null;
  return composeOf(ed)?.querySelector<HTMLElement>(DISCARD) ?? null;
}

let waiting: number | undefined;

/**
 * Run `go` now, or once the reply box is out of its way: Gmail saved the typing
 * (at most `max` ms), or the user's empty new box was discarded.
 * `still()` is asked again before a late run: false drops it (the user moved on).
 */
export function afterReplySaved(go: () => void, still: () => boolean, max = 3500) {
  clearInterval(waiting);
  waiting = undefined;
  const discard = !replyUnsaved() && emptyNewBoxDiscard();
  if (!replyUnsaved() && !discard) return go();
  dbg('close: waits for the reply box', discard ? '(empty, discarded)' : '(typing, until Gmail saves it)');
  if (discard) {
    for (const type of ['mousedown', 'mouseup', 'click']) discard.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  }
  const until = performance.now() + max;
  waiting = window.setInterval(() => {
    const busy = discard ? discard.isConnected : replyUnsaved();
    if (busy && performance.now() < until) return;
    clearInterval(waiting);
    waiting = undefined;
    if (still()) go();
  }, 40);
}
