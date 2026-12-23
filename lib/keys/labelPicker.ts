/*
 * l on a mail row (or an open email): our label picker (Jay's pick B,
 * 2026-12-14). Gmail's own label menu needs a ticked row, sits under the
 * toolbar and closes after every click; ours opens on the row under the
 * cursor and stays open while you add and remove labels.
 *
 * Gmail still does the work, out of sight. Verified on real Gmail
 * 2026-12-14: with the row ticked, l opens Gmail's menu (body > div.J-M,
 * every label as [role=menuitemcheckbox] with title = full path and
 * aria-checked, filter box input.bqf) in ~12ms; a click on an item applies
 * at once (toast "Conversation added to …") and closes the menu; the menu
 * stays open when focus moves to another field.
 *
 * While it is open it is the only thing on the page (Jay's QA 2026-12-14:
 * after one change Gmail took focus back and the list behind it moved with
 * the arrows). Every key goes to it wherever focus went, focus comes back to
 * its box, and a click outside closes it without reaching Gmail. Taking off
 * the label the list is showing (the bundle's own) happens when the picker
 * closes: done at once, Gmail takes the conversation out of the list and the
 * picker would be left with nothing to work on.
 */
import { signal } from '@preact/signals';
import { hyphenLabel, searchHash, pendingKey } from '../gmail-dom/nav';
import { stepCursor } from '../gmail-dom/cursor';
import { emailOpen } from '../gmail-dom/reader';
import { SEL, visibleRows } from '../gmail-dom/selectors';
import { sendPageKey } from '../probe/observe';
import { bundles, focusPanel, heldView, inboxRows } from '../state';
import { noteUndoAsked } from '../gmail-dom/undoOffer';
import { parseRow } from '../gmail-dom/rows';
import { droppedRow, noteLabelChange, undoToast, readSoon } from '../gmail-dom/watch';
import { dbg } from '../debug';
import { relabelCopies } from '../gmail-dom/snapshot';
import { quietTick } from '../gmail-dom/quietTick';
import { emptying } from './bundleArchive';
import { painted } from './afterPaint';
import { isOut, rowsOut, untickLeaving } from './rowOut';
import { openEmailRow } from '../gmail-dom/readMotion';
import { noteInput } from './relabel';
import { isTypingTarget, onPage } from './typing';

export type Check = 'on' | 'off' | 'some';
export interface PickLabel {
  /** Full path, as Gmail names it (Projects/Atlas). */
  name: string;
  /** Now. */
  state: Check;
  /** When the picker opened: decides the section, so rows never jump while you work. */
  was: Check;
  color: string;
  /** A change is on its way to Gmail. */
  pending?: boolean;
  failed?: boolean;
  /** Taken off when the picker closes: it is the label of the list on screen. */
  later?: boolean;
}
export interface PickerState {
  subject: string;
  from: string;
  /** Closed on screen (Esc), while what was picked waits for Gmail's labels. */
  shut?: boolean;
  /** null while Gmail's list of labels is being read. */
  labels: PickLabel[] | null;
  /** Meanwhile: the labels as last read, on or off as our copy of the inbox has them. */
  soon?: PickLabel[];
  /** More than one conversation (ticked rows). */
  many: number;
  error?: string;
}

export const picker = signal<PickerState | null>(null);

const BODY = 'gb-lp';
/** Just after the picker closed: Gmail's menu, if it comes up late, stays out of sight while it is closed again. */
const LATE = 'gb-lp-late';
const STYLE_ID = 'gb-lp-style';
/** While Gmail's menu is being closed: its filter box must be able to take focus (a hidden one cannot). */
const SHUT = 'gb-lp-shut';
function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  // Gmail's own menu and its toasts do their work unseen while ours is open.
  s.textContent = `
    body.${BODY} > div[role="menu"].J-M, body.${LATE} > div[role="menu"].J-M { opacity: 0 !important; pointer-events: none !important; }
    body.${BODY} div[role="alert"] { visibility: hidden !important; }
    body.${SHUT} > div[role="menu"].J-M { visibility: visible !important; opacity: 0 !important; pointer-events: none !important; }
  `;
  document.head.append(s);
}

/** How long Gmail may take to offer Undo for a label change. */
const UNDO_MS = 1000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(15);
  }
  return ok();
}
function press(el: HTMLElement) {
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}
const checkbox = (r: HTMLElement) => r.querySelector<HTMLElement>('[role="checkbox"]');
const ticked = (r: HTMLElement) => checkbox(r)?.getAttribute('aria-checked') === 'true';
const tickedHere = (r: HTMLElement) => ticked(r) && !isOut(r);
const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].filter((e) => e.offsetParent !== null);
const menuOpen = () => items().length > 0;
const menuItem = (name: string) => items().find((e) => e.getAttribute('title') === name);
const filterBox = () => document.querySelector<HTMLInputElement>('body > div[role="menu"].J-M input.bqf');
const checkOf = (el: HTMLElement): Check => {
  const a = el.getAttribute('aria-checked');
  return a === 'true' ? 'on' : a === 'mixed' ? 'some' : 'off';
};

let tickedByUs: HTMLElement | null = null;
/** Ends our not-ticked look of tickedByUs once Gmail has unticked it. */
let quietRelease: (() => void) | null = null;
let returnTo: HTMLElement | null = null;
let focusInput: (() => void) | null = null;
/** The picker's input registers here, so focus can come back to it after Gmail's menu took it. */
export function registerPickerInput(fn: (() => void) | null) {
  focusInput = fn;
}
/** inside: the key was typed in the picker's box (else focus had gone to Gmail). */
export type PickerKey = (e: KeyboardEvent, inside: boolean) => void;
let pickerKey: PickerKey | null = null;
/** Keys typed after l but before the picker was on screen to take them (l then ← at once). */
let early: KeyboardEvent[] = [];
export function registerPickerKeys(fn: PickerKey | null) {
  pickerKey = fn;
  const keys: [KeyboardEvent, boolean][] = early.map((e) => [e, false]);
  early = [];
  if (!fn || !keys.length) return;
  // Enter and Esc go once what was typed before them is on screen: Esc in the
  // same go found no name typed and closed with nothing picked (Q229).
  const later = (e: KeyboardEvent, inside: boolean) => void keys.push([e, inside]);
  // Closed by one of them: the ones after it are for the list (l, a name, Enter, Esc, l at once: Q275).
  const rest = () => {
    const left = keys.splice(0).map(([e]) => e);
    for (let e = left.shift(); e; e = left.shift()) {
      if (waitsForPick(e)) keyForList?.(e);
      if (e.key !== 'l') continue;
      // The next picker's: what was typed after it is its own.
      early.push(...left.splice(0));
      // Up already, in the same box: nothing registers again.
      setTimeout(() => pickerShown() && pickerKey && early.length && registerPickerKeys(pickerKey));
    }
  };
  const next = () => {
    if (pickerKey !== later && pickerKey !== fn) return rest();
    pickerKey = fn;
    for (let k = keys.shift(); k; k = keys.shift()) {
      fn(...k);
      if (keys.length && !pickerShown()) return rest();
      if (!['Enter', 'Escape'].includes(keys[0]?.[0].key ?? '')) continue;
      pickerKey = later;
      setTimeout(next);
      return;
    }
  };
  next();
}

/*
 * l pressed, and the picker can't come up yet: Gmail's cursor is still on its
 * way (l right after ↓ or e), a list is loading, the last picker is closing.
 * What is typed meanwhile is the label's name: it went to the list as
 * shortcuts, so "rec" archived the email with its e, and a d would have
 * deleted it (2026-12-22, Q189). Kept for the picker, or dropped with it.
 */
let due: (() => void) | null = null;
export function pickerDue(cancel: () => void) {
  if (!due) early = [];
  due = cancel;
}
export function pickerNotDue() {
  if (!due) return;
  due = null;
  early = [];
}
/** A label picked and Esc pressed already, the picker still to come. */
export const pickedAhead = () => !!due && early.at(-1)?.key === 'Escape';
/** True when the key was for the picker on its way. */
function typedAhead(e: KeyboardEvent): boolean {
  if (!due || pickerShown() || !e.isTrusted || e.metaKey || e.ctrlKey || e.altKey) return false;
  if (isTypingTarget(e) && !e.composedPath().some(inGmailMenu)) return false;
  // Typed, picked and closed before it could come up: what follows is for the list.
  // But l is for the next label: it joined the first, and the e's of the name after it archived emails (QA 2026-12-23, Q332).
  if (pickedAhead()) {
    if (e.key !== 'l' || e.shiftKey) return false;
    if (e.type === 'keydown' && !e.repeat) early.push(e);
    return true;
  }
  if (e.key === 'Escape' || e.key === 'ArrowLeft') {
    if (e.type !== 'keydown') return false;
    // The second l is given up, the label picked before it stands.
    const at = early.map((k) => k.key).lastIndexOf('Escape');
    if (at >= 0 && !early.slice(at).some((k) => k.key === 'Enter')) {
      early.splice(at + 1);
      return e.key === 'Escape';
    }
    // Esc after a pick only closes: the pick stands (it was dropped with the l, 2026-12-22, Q229).
    if (e.key === 'Escape' && early.some((k) => k.key === 'Enter')) {
      early.push(e);
      return true;
    }
    due();
    pickerNotDue();
    return e.key === 'Escape'; // ← goes on to do what it does
  }
  // l again before anything is typed: the l that is waiting already.
  const text = e.key.length === 1 && (e.key !== 'l' || early.length > 0);
  if (!text && !(early.length && (e.key === 'Enter' || e.key === 'Backspace'))) return false;
  if (e.type === 'keydown') early.push(e);
  return true;
}

/** The picker is on screen. */
export const pickerShown = () => !!picker.peek() && !picker.peek()!.shut;
/** It closed with something picked that Gmail has not been told yet. */
export const pickOnItsWay = () => !!picker.peek()?.shut;
// (→ right after a label picked was lost while Gmail's menu was at work, 2026-12-22, Q234.)
const WAITS = new Set(['e', 'd', 'l', 'x', 's', 'j', 'k', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'Enter', 'o']);
const waitsForPick = (e: KeyboardEvent) => WAITS.has(e.key) && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;

const inPicker = (e: Event) => e.composedPath().some((n) => n instanceof HTMLElement && n.dataset?.gbLabels !== undefined);
const pickerHasFocus = () => (document.activeElement as HTMLElement | null)?.dataset?.gbLabels !== undefined;

/** The key layer takes a key for the list that Gmail's hidden menu would have had. */
let keyForList: ((e: KeyboardEvent) => void) | null = null;
export const onKeyForList = (fn: typeof keyForList) => void (keyForList = fn);

/**
 * While the picker is open every key the user types is the picker's, and
 * focus stays in its box. Installed before the key layer and the rest, so
 * nothing of ours or Gmail's sees a key first (capture listeners on window
 * run in the order they were added). Keys we send Gmail ourselves are not
 * trusted and pass.
 */
export function installPickerGuard(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (typedAhead(e)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      noteInput();
      return;
    }
    if (!picker.peek() && e.isTrusted && (closing || !gmailMenuShown()) && !document.body.classList.contains('gb-relabel') && e.composedPath().some(inGmailMenu)) {
      // Focus left in Gmail's hidden menu (closing, or a menu closed out of
      // sight): the key is ours, never its filter box's.
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.type !== 'keydown' || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      leaveGmailBox();
      if (e.key === 'l' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (closing) openLabelPicker(closingRow);
        // Labels picked on a copy go on their row now: the l was lost and the name typed after it archived emails (QA 2026-12-23, Q329).
        else if (rowBusy) keyForList?.(e);
        else labelWhatIsShown();
      } else {
        reopen = null;
        // e, → or a move typed while Gmail's menu still had the focus went nowhere (live 2026-12-22, Q251).
        if (waitsForPick(e)) keyForList?.(e);
      }
      return;
    }
    if (!picker.peek() || !e.isTrusted) return;
    // Closed on screen: e, d, l and the moves wait for the pick (controller); nothing else reaches Gmail's menu meanwhile.
    if (pickOnItsWay()) {
      if (e.type === 'keydown' && waitsForPick(e)) return;
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || e.metaKey || e.ctrlKey) return;
      e.stopImmediatePropagation();
      // z: what Gmail has not been told yet never goes.
      if (e.type === 'keydown' && e.key === 'z') {
        picks.clear();
        typedLast = undefined;
      }
      return e.preventDefault();
    }
    e.stopImmediatePropagation();
    noteInput();
    const inside = inPicker(e);
    if (!inside) focusInput?.();
    if (e.type !== 'keydown') return;
    if (pickerKey) pickerKey(e, inside);
    else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
      e.preventDefault();
      // Esc before the picker's box is drawn (Gmail holds the page up ~0.1s over our l): it closes now.
      // Kept for the box, the next l was taken as text for it, and lost with it (6 of 8 live 2026-12-22, Q275).
      if (e.key === 'Escape' && !early.length) return void closeLabelPicker();
      if (early.length < 40) early.push(e);
    }
  };
  let pending = 0;
  const onFocus = (e: FocusEvent) => {
    if (!pickerShown() || inPicker(e) || pending) return;
    // Gmail moves focus when its menu opens or closes, and to a row when it
    // redraws the list: back to the box once it is done.
    pending = requestAnimationFrame(() => {
      pending = 0;
      if (pickerShown() && !pickerHasFocus()) focusInput?.();
    });
  };
  const types = ['keydown', 'keypress', 'keyup'] as const;
  for (const t of types) window.addEventListener(t, onKey, true);
  window.addEventListener('focusin', onFocus, true);
  return () => {
    for (const t of types) window.removeEventListener(t, onKey, true);
    window.removeEventListener('focusin', onFocus, true);
  };
}

/** Labels the list on screen is made of (#label/X, or label:X in a search). */
const norm = hyphenLabel;
/**
 * The address of the list on screen. A bundle clicked while Gmail loads another
 * is there on its copy, Gmail's address still the other's: a label taken off
 * there was not known as the list's own, its row stayed on the copy, and →
 * opened that email instead of the next (QA 2026-12-22, Q239).
 */
const viewHash = () => {
  const key = heldView.peek()?.key;
  const b = key ? bundles.peek().find((x) => x.key === key) : undefined;
  return b ? searchHash(b.query) : location.hash;
};
/** The list shows No label (Gmail's has:nouserlabels search). */
function noLabelView(): boolean {
  return /^#(?:search|advanced-search)\/[^/]*has(?:%3A|:)nouserlabels/i.test(viewHash());
}

function viewLabels(): Set<string> {
  const out = new Set<string>();
  const dec = (x = '') => {
    try {
      return decodeURIComponent(x.replace(/\+/g, ' '));
    } catch {
      return x;
    }
  };
  const hash = viewHash();
  const lab = /^#label\/([^/]+)/.exec(hash);
  if (lab) out.add(norm(dec(lab[1])));
  const srch = /^#(?:search|advanced-search)\/([^/]+)/.exec(hash);
  if (srch) for (const m of dec(srch[1]).matchAll(/(?:^|[\s(])label:("[^"]+"|[^\s()]+)/gi)) out.add(norm((m[1] ?? '').replace(/"/g, '')));
  return out;
}

/** What the picker works on, to tell when it has left the page. */
let watch: { rows: HTMLElement[]; ids: string[]; email: boolean } | null = null;
/** The conversations the picker works on, as the inbox snapshot names them. */
let targetIds: string[] = [];
const idOf = (r: HTMLElement) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? r.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ?? '';
/** Gmail at times draws a row anew while the picker is open: the one standing for it now. */
const nowRow = (r: HTMLElement) => (r.isConnected ? r : (visibleRows().find((v) => idOf(v) !== '' && idOf(v) === idOf(r)) ?? r));
/** The picker is about the open email, not rows. */
let targetIsPane = false;
function targetGone(): boolean {
  if (!watch) return false;
  if (watch.email) return !emailOpen();
  if (watch.rows.some((r) => r.isConnected && r.offsetParent !== null)) return false;
  const ids = watch.ids.filter(Boolean);
  return !ids.length || !visibleRows().some((v) => ids.includes(idOf(v)));
}
let watchTimer = 0;
function startWatch() {
  clearInterval(watchTimer);
  let goneSince = 0;
  watchTimer = window.setInterval(() => {
    if (!picker.peek()) return void clearInterval(watchTimer);
    // Gone for a moment while Gmail redraws its list is not gone.
    if (!targetGone()) return void (goneSince = 0);
    goneSince ||= Date.now();
    if (Date.now() - goneSince < 400) return;
    dbg('label picker: the conversation left the page, closing');
    clearInterval(watchTimer);
    void closeLabelPicker();
  }, 150);
}

function colors(): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of inboxRows.peek()) for (const [l, c] of Object.entries(r.labelColors)) if (c && !m.has(l)) m.set(l, c);
  for (const b of bundles.peek()) if (b.label && b.color) m.set(b.label, b.color);
  return m;
}

/**
 * A menu Gmail had let go of was hidden here (closeGmailMenu): should Gmail
 * still count it open after all, its next l only closes it. Then a second l
 * opens it. Only then: a second l after a slow first one closed the menu.
 */
let heldHidden = false;
/**
 * When a picker closed before Gmail's menu came let go of its row (0: not).
 * Unticked before Gmail got to our l, its menu never comes: the next l waited
 * the whole 1.5s for it (l, a quick Esc, l: 1.2s, live 2026-12-22, Q267).
 */
let letGoAt = 0;
const LET_GO_MS = 200;
const givenUp = () => letGoAt > 0 && performance.now() - letGoAt > LET_GO_MS;

/** Gmail's l, and a second one when Gmail only closed a menu hidden here. */
export async function sendMenuL(ms: number): Promise<boolean> {
  sendPageKey('l', 'KeyL', 76, false, 'body');
  // Gmail's menu comes in 10-130ms. Counted open after all, this l only closed it: a second one soon, not after ms.
  const come = () => menuOpen() || givenUp();
  let ok = (await until(come, heldHidden ? Math.min(ms, 500) : ms)) && menuOpen();
  if (givenUp()) {
    // It may still come: then the next l only closes it, and a second one is due soon.
    if (!ok) heldHidden = true;
    return ok;
  }
  if (!ok && heldHidden) {
    dbg('label picker: Gmail held the hidden menu; l again');
    sendPageKey('l', 'KeyL', 76, false, 'body');
    ok = await until(menuOpen, ms);
  }
  if (ok) heldHidden = false;
  return ok;
}

async function openGmailMenu(): Promise<boolean> {
  if (menuOpen()) return true;
  const ok = await sendMenuL(1500);
  // Gmail moves focus to its filter box: the user keeps typing in ours.
  if (focusInput) focusInput();
  else leaveGmailBox();
  return ok;
}

/** Gmail's label menu on screen for the user (not hidden by us or a label fill). */
function gmailMenuShown(): boolean {
  return [...document.querySelectorAll<HTMLElement>('body > div[role="menu"].J-M')].some((m) => {
    const cs = getComputedStyle(m);
    return cs.opacity !== '0' && cs.visibility !== 'hidden' && m.getBoundingClientRect().height > 0;
  });
}
const inGmailMenu = (n: EventTarget | null | undefined) => n instanceof Element && !!n.closest('body > div[role="menu"].J-M');
/**
 * The picker has gone but Gmail's hidden menu still has focus in its filter
 * box: an l typed then went into that box (live on 1.0.213: the next picker
 * listed only the labels starting with L), and keys never reached the page.
 */
function leaveGmailBox() {
  const a = document.activeElement as HTMLElement | null;
  if (inGmailMenu(a)) a?.blur();
}

/*
 * Gmail's menu closes on Escape only from its own filter box: with focus
 * anywhere else (Gmail moves it to the open email or a row) Escape did
 * nothing and the menu was left on screen once the picker had gone (QA D40,
 * Jay 2026-12-15). l toggles it, as Gmail's toolbar button does.
 */
export async function closeGmailMenu(): Promise<boolean> {
  if (!menuOpen()) return true;
  const box = filterBox();
  if (box) {
    // Hidden by a label fill (visibility hidden), the box could not take
    // focus and the Escape went to the page: the menu stayed, and showed once
    // the fill was done (Jay 2026-12-17).
    installStyle();
    document.body.classList.add(SHUT);
    box.focus();
    const focused = document.activeElement === box;
    if (focused) sendPageKey('Escape', 'Escape', 27, false, 'active');
    const shut = focused && (await until(() => !menuOpen(), 600));
    document.body.classList.remove(SHUT);
    if (shut) {
      // Not left in its box: the next key typed there was lost to Gmail.
      if (!picker.peek()) leaveGmailBox();
      return true;
    }
  }
  return hideGmailMenu();
}

function hideGmailMenu(): boolean {
  /*
   * Gmail at times leaves its menu on screen with no hold on it any more
   * (live 2026-12-21, after l moved a mail to another bundle): Escape in its
   * box, l and a real click outside all left it there, and the l we sent to
   * toggle it opened it again. The late-menu watch went on sending Escape
   * and l every second (arrows felt heavy, focus went into the menu's box),
   * then the menu showed. Gmail closes its menus with an inline
   * display:none and sets its style again when it opens one (verified live):
   * closed that way, it is as Gmail closes it.
   */
  for (const m of document.querySelectorAll<HTMLElement>('body > div[role="menu"].J-M')) if (m.querySelector('[role="menuitemcheckbox"]')) m.style.setProperty('display', 'none');
  heldHidden = true;
  const ok = !menuOpen();
  dbg('label picker: Gmail’s menu would not close; hidden as Gmail hides it', ok, !!filterBox(), document.activeElement?.tagName);
  return ok;
}

/*
 * Gmail can bring its menu up a moment after the picker closed (an l still
 * on its way when an email is open: 0.6s later, QA D40). For two seconds
 * after closing, a menu nobody asked for is kept out of sight and closed.
 * Anything the user does in that time (Gmail's own label button, a key)
 * ends the watch, so a menu they open themselves shows as usual.
 */
let stopLate: (() => void) | null = null;
export function guardLateMenu(row: HTMLElement | null = null) {
  stopLate?.();
  document.body.classList.add(LATE);
  const end = Date.now() + 2000;
  let busy = false;
  // Only a press ends it (Gmail's own label button). Keys never open Gmail's
  // label menu any more (l is ours), and a j or an l right after closing
  // ended the watch and left a late menu on screen (Jay 2026-12-17).
  const onUser = (e: Event) => {
    if (e.isTrusted) stop();
  };
  // A menu that is still up when the two seconds are over (Gmail kept it
  // open after the label went, or would not close at first) stays out of
  // sight until it is closed: it showed on screen, the "Label as" menu of the
  // mail that had just left (Jay 2026-12-21).
  const last = Date.now() + 8000;
  const t = window.setInterval(() => {
    if (picker.peek() || Date.now() > last || (Date.now() > end && !busy && !menuOpen())) return stop();
    if (busy || !menuOpen()) return;
    busy = true;
    dbg('label picker: Gmail’s menu came up after closing, closing it');
    void closeGmailMenu().finally(() => {
      busy = false;
      // Its filter box had taken the focus from the row (l, Esc before the menu came).
      if (row?.isConnected && row.dataset.gbOut === undefined && !picker.peek() && onPage(document.activeElement)) row.focus({ preventScroll: true });
    });
  }, 40);
  const stop = () => {
    clearInterval(t);
    removeEventListener('pointerdown', onUser, true);
    document.body.classList.remove(LATE);
    stopLate = null;
  };
  addEventListener('pointerdown', onUser, true);
  stopLate = stop;
}

/**
 * Open the picker for the row under the cursor, the ticked rows, or the
 * open email. Returns false when there is nothing to label.
 */
export function openLabelPicker(row: HTMLElement | null): boolean {
  if (picker.peek()) return true;
  if (closing) {
    // l again while the last one is still closing: it opens once that is done
    // (it was dropped, and l looked dead).
    reopen = () => {
      if (emailOpen() || visibleRows().some(tickedHere)) return openLabelPicker(null);
      // The row it was pressed on may be the one that just left (its label
      // taken off): then the row that took its place, under Gmail's cursor.
      if (row?.isConnected && row.offsetParent !== null && row.dataset.gbOut === undefined) return openLabelPicker(row);
      return labelWhatIsShown();
    };
    // Another key before it opens (l then ← at once): that one wins, the picker stays shut.
    const mine = reopen;
    const cancel = (e: KeyboardEvent) => {
      if (!e.isTrusted || e.key === 'l' || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if (reopen === mine) reopen = null;
      removeEventListener('keydown', cancel, true);
    };
    addEventListener('keydown', cancel, true);
    pickerDue((dueAfterClose = () => {
      if (reopen === mine) reopen = null;
    }));
    setTimeout(() => removeEventListener('keydown', cancel, true), 3000);
    return true;
  }
  const open = emailOpen();
  // Not a row leaving: Gmail keeps the row it archives ticked until it goes,
  // and l right after e opened on that row (QA Q141).
  const tickedRows = visibleRows().filter(tickedHere);
  if (!open && !row && !tickedRows.length) return false;
  installStyle();
  document.body.classList.add(BODY);
  /*
   * The watch the last picker left behind (2s) ends here. With Esc right
   * after this l it took the menu we were waiting for as a late one and shut
   * it: we waited on 1.5s, the row ticked and the next l dead (QA Q164).
   */
  stopLate?.();
  returnTo = (document.activeElement as HTMLElement | null) ?? null;
  const target = open ? null : tickedRows.length ? null : row;
  const subj = open
    ? (document.querySelector<HTMLElement>('div[role="main"] h2.hP')?.textContent ?? '').trim()
    : tickedRows.length > 1
      ? ''
      : ((target ?? tickedRows[0])?.querySelector('.bog, .y6')?.textContent ?? '').trim();
  const from = open || tickedRows.length > 1 ? '' : ((target ?? tickedRows[0])?.querySelector('.yW [email], .yX [email], [email]')?.getAttribute('name') ?? '').trim();
  due = null;
  handOver = null;
  const rows = open ? [] : target ? [target] : tickedRows;
  const perm = open ? document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id') : null;
  const ids = rows.map(idOf);
  targetIds = open ? (perm ? ['#' + perm] : []) : ids.filter(Boolean);
  /*
   * Gmail's menu takes 0.1-0.4s, ~1s right after an e (it waits for the
   * archived row to go): the list stood empty that long, and a label picked in
   * that time was lost with Esc (live 2026-12-22, Q203, Q256). The labels as
   * last read stand in from the first frame, as on a copy after z; Gmail's own
   * take over once they are in.
   */
  const soon = targetIds.length === 1 && known.length ? knownLabels(targetIds[0]!) : undefined;
  picker.value = { subject: subj, from, labels: null, many: open ? 1 : Math.max(1, tickedRows.length), ...(soon && { soon }) };
  picks.clear();
  targetIsPane = open;
  watch = { rows, ids, email: open };
  startWatch();
  const mine = ++session;
  sent.clear();
  wanted.clear();
  opening = readGmailMenu(target, mine);
  return true;
}

/**
 * l while a copy stands in for Gmail's list (z searches the bundle again,
 * ~3s live): the picker came up only once the list was in, and nothing showed
 * until then (2026-12-22, Q187). It opens at once, for the conversation the
 * copy's cursor is on; `ready` gives its row in Gmail's list, null when it is
 * not there. False when the picker can't open now.
 */
export function openLabelPickerAhead(
  on: { id: string; subject: string; from: string },
  ready: (still: () => boolean) => Promise<HTMLElement | null>,
  giveBack: (picks: LabelPicks, leaves: boolean) => boolean,
): boolean {
  if (picker.peek() || closing) return false;
  installStyle();
  document.body.classList.add(BODY);
  stopLate?.();
  clearInterval(watchTimer);
  returnTo = null;
  watch = null;
  targetIds = [on.id];
  targetIsPane = false;
  due = null;
  picker.value = { subject: on.subject, from: on.from, labels: null, many: 1, soon: knownLabels(on.id, true) };
  picks.clear();
  const mine = ++session;
  sent.clear();
  wanted.clear();
  const still = () => !!picker.peek() && session === mine;
  handOver = giveBack;
  opening = (async () => {
    const row = await ready(still);
    if (!still()) return;
    handOver = null;
    if (!row) {
      picker.value = { ...picker.peek()!, labels: [], error: 'This conversation is no longer in the list.' };
      return;
    }
    returnTo = row;
    watch = { rows: [row], ids: [on.id], email: false };
    startWatch();
    await readGmailMenu(row, mine);
  })();
  return true;
}

/*
 * On the copy after a z Gmail's menu can only be read ~3s later, and the
 * picker stood empty until then (live 2026-12-22, Q192). It shows the labels
 * as last read; what is picked there is kept, and done once the menu is in.
 * Nothing read since the page loaded: the labels in the inbox, as our bundles
 * show them, the rest a moment later (live 2026-12-22, Q197: empty for 1s).
 */
let known: string[] = [];
/** The labels a search shows: names that start with it first, then the rest in Gmail's order. */
export function labelsFor(all: PickLabel[], q: string): PickLabel[] {
  const s = q.toLowerCase();
  const starts = (l: PickLabel) => (l.name.toLowerCase().startsWith(s) || l.name.toLowerCase().split('/').some((x) => x.startsWith(s)) ? 0 : 1);
  return all.filter((l) => l.name.toLowerCase().includes(s)).sort((a, b) => starts(a) - starts(b));
}
/*
 * Esc on the copy with a label picked: the picker stayed on screen until
 * Gmail's list was in and the label done (~3s), and a d pressed meanwhile went
 * to it and was lost (2026-12-22, Q204). The copy's keys take the picks along
 * (controller): done under the copy, in the order they were pressed.
 */
export type LabelPicks = [name: string, want: 'on' | 'off'][];
let handOver: ((picks: LabelPicks, leaves: boolean) => boolean) | null = null;
/** Picks handed over and not done yet, by conversation: an l there shows them as done. */
const onTheirWay = new Map<string, Map<string, 'on' | 'off'>>();
export function notePicks(id: string, picks: LabelPicks | null) {
  if (picks) {
    onTheirWay.set(id, new Map([...(onTheirWay.get(id) ?? []), ...picks]));
    for (const [name, want] of picks) showOnCopies([id], name, want === 'on');
  } else onTheirWay.delete(id);
}
/** Its label is the list's own (or its first, in No label): it goes out of the list. */
const takesItOut = ([name, want]: LabelPicks[number]) => (want === 'off' ? viewLabels().has(norm(name)) : noLabelView() && !CATEGORIES.has(name));

/** labelRow is at work, with Gmail's label menu open out of sight. */
let rowBusy = false;
export const labelRowBusy = () => rowBusy;
/** Labels picked on the copy, on Gmail's own row under it. */
export async function labelRow(row: HTMLElement, id: string, some: LabelPicks, leaves: boolean) {
  installStyle();
  document.body.classList.add(BODY);
  stopLate?.();
  sent.clear();
  const own: Tick = { row, release: null };
  const theirs = onTheirWay.get(id);
  rowBusy = true;
  try {
    await untickLeaving(() => true);
    row = nowRow(row);
    for (const r of visibleRows()) if (r !== row && !isOut(r) && ticked(r)) press(checkbox(r)!);
    if (!ticked(row)) {
      own.release = quietTick(row);
      const c = checkbox(row);
      if (c) press(c);
    }
    own.row = row;
    if (leaves) rowsOut([row], true);
    for (const [name, want] of some) if (!(await apply(name, want, [id], own))) showOnCopies([id], name, want !== 'on');
    await closeGmailMenu();
    leaveGmailBox();
    guardLateMenu();
    row = nowRow(row);
    if (row.isConnected && ticked(row)) press(checkbox(row)!);
  } finally {
    own.release?.();
    // Not for the picker that may be open by now, on another email: it waited ~1s for Gmail's menu to show this one's change (Q242).
    sent.clear();
    // Not what was picked for it since.
    if (onTheirWay.get(id) === theirs) notePicks(id, null);
    rowBusy = false;
    if (!picker.peek()) document.body.classList.remove(BODY);
  }
}

const picks = new Map<string, 'on' | 'off'>();
/**
 * `copy`: the row stands in the bundle's list, so it has the bundle's label
 * (none, in No label). Right after z it was still down as taken off, until
 * Gmail's Undo was in: l and the label then put it on instead of taking it off
 * once more, and nothing happened (QA 2026-12-22, Q241).
 */
function knownLabels(id: string, copy = false): PickLabel[] | undefined {
  // l soon after z: the email shows again, but is not back in the inbox until
  // Gmail's Undo is in; the list stood empty for 3s (live 2026-12-22, Q201).
  const r = inboxRows.peek().find((x) => x.id === id) ?? droppedRow(id);
  if (!r) return undefined;
  const col = colors();
  const inInbox = () => [...new Set([...inboxRows.peek().flatMap((x) => x.labels), ...bundles.peek().flatMap((b) => b.label ?? [])])].sort((a, b) => a.localeCompare(b));
  const own = copy ? viewLabels() : null;
  const sure = (name: string): Check | undefined => (own?.size === 1 && own.has(norm(name)) ? 'on' : own && noLabelView() && !CATEGORIES.has(name) ? 'off' : undefined);
  const names = known.length ? known : inInbox();
  if (!names.length) return undefined;
  return names.map((name) => {
    const st: Check = onTheirWay.get(id)?.get(name) ?? sure(name) ?? (r.labels.includes(name) ? 'on' : 'off');
    return { name, state: st, was: st, color: col.get(name) ?? '' };
  });
}
/** Enter or a click on one of them. */
export function pickSoon(name: string) {
  const p = picker.peek();
  const l = p?.soon?.find((x) => x.name === name);
  if (!p?.soon || !l) return;
  const want = l.state === 'on' ? 'off' : 'on';
  if (want === l.was) picks.delete(name);
  else picks.set(name, want);
  picker.value = { ...p, soon: p.soon.map((x) => (x === l ? { ...x, state: want } : x)) };
}

/** Tick the row (if any), open Gmail's own menu out of sight and list its labels. */
async function readGmailMenu(target: HTMLElement | null, mine: number) {
  // The picker on screen first: Gmail ticking the row and opening its menu
  // blocks the page 0.12s, and l showed nothing until then (live 2026-12-22, Q157).
  await painted();
  if (!picker.peek() || session !== mine) return; // l, Esc at once
  /*
   * e, then l at once: Gmail keeps the archived row ticked until it drops it
   * (~0.4-0.9s), and the label went on that conversation too (2026-12-22, Q188).
   */
  await untickLeaving(() => !!picker.peek() && session === mine);
  if (!picker.peek() || session !== mine) return;
  // Gmail can draw its list anew for that e: the row is another element, and
  // the menu never came for the old one (2026-12-22, Q203).
  if (target) target = nowRow(target);
  // Nothing was ticked at the l: a row ticked since is one Gmail put back (Undo) or drew anew, and the label went on it too (Q198).
  if (target) for (const r of visibleRows()) if (r !== target && idOf(r) !== idOf(target) && !isOut(r) && ticked(r)) press(checkbox(r)!);
  if (target && !ticked(target)) {
    const c = checkbox(target);
    // Gmail needs the row ticked; the tick, its blue and Gmail's bulk toolbar stay out of sight (QA C4).
    quietRelease = quietTick(target);
    if (c) press(c);
    tickedByUs = target;
  }
  // One still up is the last email's: its labels were taken for this one's (Q330).
  if (menuOpen()) hideGmailMenu();
  const ok = await openGmailMenu();
  // Closed before Gmail's menu came up: closeLabelPicker waits for this, then closes it.
  if (!picker.peek() || session !== mine) return;
  if (!ok) {
    picker.value = { ...picker.peek()!, labels: [], error: 'Gmail’s label menu didn’t open. Try again.' };
    return;
  }
  const col = colors();
  const labels = items().map((el) => {
    const name = el.getAttribute('title') ?? el.textContent?.trim() ?? '';
    const st = checkOf(el);
    return { name, state: st, was: st, color: col.get(name) ?? '' };
  });
  dbg('label picker', labels.length, 'labels');
  if (labels.length) known = labels.map((l) => l.name);
  picker.value = { ...picker.peek()!, labels, soon: undefined };
  for (const [name, want] of picks) if (labels.find((l) => l.name === name)?.state !== want) toggleLabel(name);
  picks.clear();
}
/** The picker's first opening of Gmail's menu, while it is on its way. */
let opening: Promise<void> = Promise.resolve();
/** An l pressed while the picker was closing. */
let reopen: (() => boolean) | null = null;
let session = 0;
/** What drops that l (see pickerDue). */
let dueAfterClose: (() => void) | null = null;
/** The row the closing picker was on, for an l pressed while it closes. */
let closingRow: HTMLElement | null = null;
/** It ticked that row itself, for Gmail's label menu; else the ticks are the user's. */
export const pickTickIsOurs = () => !!closingRow;

let queue: Promise<unknown> = Promise.resolve();
/*
 * Enter pressed fast on one label (on, off, on): Gmail's menu, opened again
 * right after a change, still showed the label as it was before it, so the
 * 3rd saw it "on" and did nothing. The picker showed it on, Gmail had it off
 * (live 2026-12-18, Q54). Each change now runs with the state asked for last
 * (fast presses are one change, or none), and waits for Gmail's menu to show
 * the last change it made before it reads it.
 */
/** The state last asked for each label in this picker. */
const wanted = new Map<string, Check>();
/** What Gmail was last told for each label in this picker. */
const sent = new Map<string, Check>();
function update(name: string, fn: (l: PickLabel) => PickLabel) {
  const p = picker.peek();
  if (!p?.labels) return;
  picker.value = { ...p, labels: p.labels.map((l) => (l.name === name ? fn(l) : l)) };
}

/**
 * Gmail draws its list again ~0.9s after a label, and a tick of ours in it can
 * go with that: l, a label, and the same on the next email soon after labelled
 * nothing, and the row that had left came back (QA 2026-12-22, Q262).
 */
type Tick = { row: HTMLElement; release: (() => void) | null };
/** The picker's own tick; a label handed on from a copy has another (labelRow). */
const pickerTick = {
  get row() {
    return tickedByUs;
  },
  set row(r) {
    tickedByUs = r;
  },
  get release() {
    return quietRelease;
  },
  set release(f) {
    quietRelease = f;
  },
};
/** Off the page counts too: the old element still says ticked. */
const lostTick = (t: Tick) => {
  const row = nowRow(t.row);
  return !row.isConnected || !ticked(row);
};
async function tickAgain(t: Tick): Promise<boolean> {
  if (!lostTick(t)) return true;
  dbg('label picker: the row lost its tick, ticked again');
  // Its menu, open already, is for what was ticked before.
  await closeGmailMenu();
  // Gmail's list is empty for a moment as it is drawn again.
  if (!(await until(() => nowRow(t.row).isConnected, 1500))) return false;
  const row = nowRow(t.row);
  t.release?.();
  t.release = quietTick(row);
  t.row = row;
  const c = checkbox(row);
  if (c && !ticked(row)) press(c);
  return until(() => ticked(row), 300);
}

/*
 * Gmail's menu can go at once and the label come only 0.4s later, its menu back on screen in
 * between. Taken for done, an e right after archived nothing though the row left, and the next
 * email's l met that menu and got no label (live 2026-12-23, Q330). Done is once Gmail shows it:
 * on the row, or in its toast. Not waited for longer than this.
 */
const SHOWS_MS = 1200;
function gmailShows(ids: string[], name: string, on: boolean, toastBefore: string): boolean {
  if (undoToast() !== '' && undoToast() !== toastBefore) return true;
  const its = visibleRows().filter((r) => ids.includes(idOf(r)));
  return its.length === 0 || its.every((r) => parseRow(r).labels.includes(name) === on);
}

/** Gmail adds or takes off one label, through its hidden menu. */
async function apply(name: string, want: Check, ids = targetIds, own?: Tick): Promise<boolean> {
  let ok = false;
  const pane = targetIsPane;
  const tick = () => own ?? (pickerTick.row ? (pickerTick as Tick) : null);
  const first = tick();
  if (first && !(await tickAgain(first))) return (dbg('label picker: its row is gone, not labelled', name), false);
  for (let attempt = 0; attempt < 2 && !ok; attempt++) {
    if (!(await openGmailMenu())) continue;
    let item = menuItem(name);
    // A late menu: shut it and open it again until it shows Gmail's last change.
    const last = sent.get(name);
    for (let wait = 0; item && last && checkOf(item) !== last && wait < 8; wait++) {
      dbg('label picker: Gmail’s menu still shows', name, 'as before; again');
      await closeGmailMenu();
      await new Promise((r) => setTimeout(r, 150));
      if (!(await openGmailMenu())) break;
      item = menuItem(name);
    }
    if (!item) {
      const box = filterBox();
      if (box) {
        box.value = name;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        await until(() => !!menuItem(name), 800);
        item = menuItem(name);
      }
    }
    if (!item) break;
    if (checkOf(item) === want) {
      ok = true;
      break;
    }
    // Another email is in the pane by now: not that one.
    const perm = pane && document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id');
    if (perm && ids.length && !ids.includes('#' + perm)) {
      dbg('label picker: another email is open, not labelled');
      await closeGmailMenu();
      break;
    }
    // Gmail drew its list again with the menu open: the click would label nothing (QA 2026-12-23, Q328).
    const now = tick();
    if (now && lostTick(now)) {
      if (await tickAgain(now)) continue;
      break;
    }
    noteUndoAsked(emailOpen() ? undefined : ids);
    const toastBefore = undoToast();
    press(item);
    // One conversation: Gmail applies the click and closes its menu.
    // Several ticked: it waits for its Apply button.
    await until(() => !menuOpen() || !!applyButton(), 800);
    const btn = applyButton();
    if (btn) press(btn);
    ok = await until(() => !menuOpen(), 1200);
    // Told before the wait: a row that left the list meanwhile was no longer known, and No label missed the email (#362).
    if (ok && want !== 'some') noteLabelChange(ids, name, want === 'on');
    if (ok && want !== 'some' && !CATEGORIES.has(name)) {
      if (!(await until(() => gmailShows(ids, name, want === 'on', toastBefore), SHOWS_MS))) dbg('label picker: Gmail does not show the label yet', name);
      // Back meanwhile, for the email just labelled: never the next one's menu. (Escape leaves that one there: 0.6s for nothing.)
      if (menuOpen()) hideGmailMenu();
    }
  }
  if (ok) sent.set(name, want);
  dbg('label picker', name, want, ok ? 'done' : 'FAILED');
  return ok;
}

/*
 * Gmail's menu lists the inbox categories with the labels. A conversation is
 * in exactly one: ticking one moves it there (the old one goes), and Gmail
 * ignores a click that would take it out of its category. The picker showed
 * both ticked after a move, and showed a category it could not take off as
 * gone (live 2026-12-18, Q51).
 */
const CATEGORIES = new Set(['Social', 'Promotions', 'Updates', 'Forums']);

/**
 * The other bundles' copies of these rows show the change before Gmail has
 * made it (0.3-1s): ↑ to another bundle right after Esc showed the old chip.
 */
function showOnCopies(ids: string[], name: string, on: boolean) {
  if (!CATEGORIES.has(name)) relabelCopies(ids, name, on);
}

/** Add or take off one label. Shows at once; Gmail applies it in the background, one at a time. */
export function toggleLabel(name: string) {
  const p = picker.peek();
  const l = p?.labels?.find((x) => x.name === name);
  if (!p || !l) return;
  const want: Check = l.state === 'on' ? 'off' : 'on';
  const category = CATEGORIES.has(name) && p.many === 1;
  if (category && want === 'off') return dbg('label picker: a category stays until another is picked', name);
  if (l.later) {
    // Put back before it was ever taken off (or on): nothing for Gmail to do.
    update(name, (x) => ({ ...x, later: false, state: x.was }));
    if (l.was === 'on' || l.state === 'on') return;
  } else if (want === 'off' && viewLabels().has(norm(name))) {
    update(name, (x) => ({ ...x, state: 'off', later: true, failed: false }));
    return;
  } else if (want === 'on' && noLabelView() && !CATEGORIES.has(name)) {
    /*
     * In No label any label of the user's (not a Gmail category) takes the conversation out of the list: Gmail
     * kept the row ~0.7s under the open picker, then it popped out and the
     * picker shut (QA Q34, live 2026-12-18). As the list's own label: last.
     */
    update(name, (x) => ({ ...x, state: 'on', later: true, failed: false }));
    return;
  }
  update(name, (x) => ({ ...x, state: want, pending: true, failed: false }));
  wanted.set(name, want);
  const was = l.was;
  const ids = targetIds;
  showOnCopies(ids, name, want === 'on');
  // Runs even if the picker closes first: a change you made is never dropped.
  queue = queue.then(async () => {
    const now = wanted.get(name) ?? want;
    // Asked back to what Gmail has (an even run of presses): nothing to do.
    if (now === (sent.get(name) ?? was)) {
      if (wanted.get(name) === now) update(name, (x) => ({ ...x, pending: false, failed: false, state: now }));
      return;
    }
    const ok = await apply(name, now);
    if (!ok && was !== 'some') showOnCopies(ids, name, (sent.get(name) ?? was) === 'on');
    if (picker.peek()) focusInput?.();
    if (wanted.get(name) === now) update(name, (x) => ({ ...x, pending: false, failed: !ok, state: ok ? now : x.was }));
    if (ok && category && now === 'on') for (const c of CATEGORIES) if (c !== name) update(c, (x) => ({ ...x, state: 'off' }));
  });
}

function applyButton(): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>('body > div[role="menu"].J-M [role="menuitem"]')].find(
      (e) => e.offsetParent !== null && /^apply$/i.test(e.textContent?.trim() ?? ''),
    ) ?? null
  );
}

let closing = false;
/** What was picked takes the row out of this list. */
let closingTakesOut = false;
/** Esc came while something picked early waits for Gmail's labels. */
let closeNext = false;
/** The picker is closing (its changes still on their way to Gmail): an l now opens it again after. */
export const pickerClosing = () => closing || rowBusy;
/** The same, with a label not yet on in Gmail: an e then archived the email first, and the label was lost (QA 2026-12-23, Q325). */
export const pickBeingDone = () => closing && !closingTakesOut && [...wanted].some(([name, want]) => sent.get(name) !== want);
/** Close the picker. Waits for changes on their way, then gives Gmail its list back as it was. */
/** Enter on a search before any label was there, then Esc. */
let typedLast: { q: string; at: number } | undefined;
export async function closeLabelPicker(typed?: { q: string; at: number }) {
  if (!picker.peek() || closing || closeNext) return;
  if ((picks.size || typed) && picker.peek()!.labels === null) {
    const some: LabelPicks = [...picks];
    if (!typed && handOver?.(some, some.some(takesItOut))) {
      handOver = null;
      session++;
      picks.clear();
      early = [];
      picker.value = null;
      document.body.classList.remove(BODY);
      return;
    }
    // Something was picked before Gmail's labels were in: done first. The picker is gone at once (not over an open email: its keys can't wait).
    // (Opened on a copy it has no row yet: it stayed on screen, and the e after Esc was typed into it, Q322.)
    if (handOver || (watch && !watch.email)) picker.value = { ...picker.peek()!, shut: true };
    typedLast = typed;
    closeNext = true;
    await opening;
    closeNext = false;
    // It could not be done: that is said.
    if (picker.peek()?.error) return void (picker.value = { ...picker.peek()!, shut: false });
    const name = typedLast && labelsFor(picker.peek()?.labels ?? [], typedLast.q)[typedLast.at]?.name;
    if (name) toggleLabel(name);
  }
  const p = picker.peek();
  if (!p || closing) return;
  closing = true;
  closingRow = tickedByUs;
  try {
    clearInterval(watchTimer);
    const later = (p.labels ?? []).filter((l) => l.later).map((l) => ({ name: l.name, want: l.state === 'on' ? ('on' as const) : ('off' as const) }));
    closingTakesOut = later.length > 0;
    const gone = targetGone();
    const laterIds = targetIds;
    if (!gone) for (const l of later) showOnCopies(laterIds, l.name, l.want === 'on');
    const target = watch && { ...watch, rows: watch.rows.map(nowRow) };
    watch = null;
    picker.value = null;
    // Not what is typed for the next l already, on the next email (Q259).
    if (!due) early = [];
    /*
     * Esc before Gmail's menu came: nothing to apply. The row is let go now,
     * not once that menu is in, up to 3s on: it stayed ticked and focus on
     * nothing (l once more after a burst of l, Esc, live 2026-12-22, Q174).
     */
    let row: HTMLElement | null = null;
    const untick = () => {
      if (!tickedByUs) return;
      // Drawn anew meanwhile, the row stayed ticked: we unticked the old one (live 2026-12-22, Q171).
      row = nowRow(tickedByUs);
      tickedByUs = null;
      if (ticked(row)) {
        const c = checkbox(row);
        if (c) press(c);
      }
      quietRelease?.();
      quietRelease = null;
    };
    const letGo = !!tickedByUs && p.labels === null;
    if (letGo) {
      untick();
      letGoAt = performance.now();
      if (returnTo?.isConnected && returnTo.closest('[data-gb-host]')) focusPanel();
      else row!.focus({ preventScroll: true });
    }
    // Gmail's menu may still be coming up (l then Esc at once): wait for it,
    // so it is closed below and not left on screen.
    await opening;
    await queue;
    // The list's own label last: Gmail takes the conversation out of the list now.
    // In a bundle (a Gmail search) it kept the row ~0.9s and then it popped
    // out (QA Q32, live 2026-12-18). It slides out at once, as on e.
    let cursorOn: HTMLElement | null = null;
    let below = false;
    let moveOn: (() => void) | null = null;
    if (!gone && later.length && target) {
      const open = target.email ? openEmailRow() : null;
      const out = open ? [open] : target.rows.filter((r) => r.isConnected && r.offsetParent !== null);
      // All of them: the bundle is empty, on to the next one as after e. An
      // open email stays open, as Gmail leaves it (its own Labels menu, Q44):
      // moving Gmail's cursor opened the next email and marked it read (live
      // 2026-12-18, Q53).
      if (!open) moveOn = emptying(out.length);
      if (moveOn) {
        rowsOut(out, true);
        await painted();
      } else if (out.length < visibleRows().length) {
        // Gmail's cursor moves on to the next row once the label is off, not
        // during: a j sent while Gmail's menu was still up for the change
        // went to the menu (the rows had closed up, the cursor stayed behind).
        cursorOn = open ? null : (out.find((r) => r.matches(SEL.cursorRow.join(','))) ?? null);
        if (cursorOn) {
          const all = visibleRows();
          below = all.slice(all.indexOf(cursorOn) + 1).some((r) => !out.includes(r));
        }
        rowsOut(out, true);
        await painted();
      }
    }
    const toastBefore = undoToast();
    if (!gone) for (const l of later) if (!(await apply(l.name, l.want))) showOnCopies(laterIds, l.name, l.want !== 'on');
    await closeGmailMenu();
    if (cursorOn?.isConnected && cursorOn.matches(SEL.cursorRow.join(','))) {
      const a = document.activeElement;
      if (onPage(a) || a === cursorOn || !!a?.closest('div[role="main"]')) stepCursor(below ? 1 : -1, 'active');
    }
    leaveGmailBox();
    guardLateMenu(letGo ? row : null);
    untick();
    // Gmail's last toast (with its Undo) may show now: the picker is gone.
    document.body.classList.remove(BODY);
    // On to the next bundle once Gmail offers its Undo: gone to another list
    // before that, it never offered one, and z did nothing (live 2026-12-22, Q169).
    if (moveOn) {
      await until(() => undoToast() !== '' && undoToast() !== toastBefore, UNDO_MS);
      moveOn();
    }
    // Opened from the bundles panel: back there, not to the row.
    if (returnTo?.isConnected && returnTo.closest('[data-gb-host]')) focusPanel();
    // Let go already: not taken back from where the user went since.
    else if (!letGo || onPage(document.activeElement)) {
      // Not a row on its way out (its label just went): the next l found nothing there.
      const here = (r: HTMLElement | null) => !!r?.isConnected && r.dataset.gbOut === undefined;
      const back = here(row) ? row : here(returnTo) ? returnTo : null;
      back?.focus({ preventScroll: true });
    }
    returnTo = null;
  } finally {
    closing = false;
    closingRow = null;
    letGoAt = 0;
    // A bundle clicked meanwhile waited for the label.
    if (pendingKey()) readSoon();
  }
  const again = reopen;
  reopen = null;
  again?.();
  // Only its own l: one waiting for Gmail's cursor goes on. l, a name, Enter, Esc
  // and the same again right after an e: the second l and its name were dropped
  // here, and its Enter opened an email (QA 2026-12-22, Q259).
  if (!picker.peek() && due === dueAfterClose) pickerNotDue();
}

/**
 * l from outside the list (the bundles panel): the open email, the ticked
 * rows, or the row Gmail's cursor is on.
 */
export function labelWhatIsShown(): boolean {
  if (emailOpen() || visibleRows().some(tickedHere)) return openLabelPicker(null);
  const row = visibleRows().find((r) => r.matches(SEL.cursorRow.join(',')) && r.dataset.gbOut === undefined) ?? null;
  dbg('label picker from outside the list', emailOpen(), visibleRows().length, !!row);
  return row ? openLabelPicker(row) : false;
}
