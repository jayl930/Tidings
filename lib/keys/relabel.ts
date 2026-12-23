/*
 * Fill in a label on a whole conversation (rather than search by
 * subject:"…").
 *
 * Gmail's label search matches single emails. When some emails of a
 * conversation lack the label (often your own replies), label:X misses
 * the conversation even though the inbox shows it with X. Gmail's label
 * menu shows X as already checked for such a conversation, and labels
 * apply to every email of a conversation, so the only way to fill it in
 * is: take the label off, then put it back. If putting it back fails, try
 * again; if that fails too, say so and keep the subject search instead.
 *
 * It runs out of sight (QA 2026-12-14): it ran the moment a bundle opened,
 * while the user was going down the bundles. Gmail went to a subject search
 * and back, so they saw the list go blank, Gmail's label menu open and close
 * four times and its toasts, and their keys did nothing meanwhile. Now the
 * bundle shows those conversations by subject at once, and the fill waits
 * for a quiet moment (no keys, clicks or scrolling for a while) with them on
 * screen. It works on that list, in place: the view stays as it was under a
 * copy of itself (like Refresh), Gmail's label menu and toasts stay hidden,
 * the label goes off and on in one opening of the menu, and Gmail goes
 * nowhere. Keys pressed meanwhile wait and then run (lib/keys/controller).
 */
import type { IncludedThread } from '../bundles/group';
import { cancelPending, flushPending, owesHere, pauseNav, pendingKey } from '../gmail-dom/nav';
import { emailOpen } from '../gmail-dom/reader';
import { noteOwnUndo, undoOffered } from '../gmail-dom/undoOffer';
import { visibleRows } from '../gmail-dom/selectors';
import { dropSnapshot, freezeList, holdSnapshot, snapshotUp } from '../gmail-dom/snapshot';
import { isInboxView, labelFillSafe, labelsChangedSince, listHash, listLoading, readSoon } from '../gmail-dom/watch';
import { syncHome } from '../home/view';
import { closeGmailMenu, guardLateMenu, sendMenuL } from './labelPicker';
import { activeKey, allKey, heldView, scanning, shownKey } from '../state';
import { rowsIn, rowsOut, showNote, until, wait } from './bundleArchive';
import { dbg } from '../debug';

/** Hides Gmail's label menu and its toasts while a label is filled in. */
const QUIET = 'gb-relabel';
const QUIET_TOAST = 'gb-relabel-toast';
const STYLE_ID = 'gmail-bundles-relabel-style';
function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  // Gmail's label menu is a div[role=menu] on <body>; its toast is div[role=alert] (live, 2026-12-14).
  // Clicks would go through the copy to Gmail's list underneath, which is the
  // fill's search, not the view on screen: none land there meanwhile.
  st.textContent = `
body.${QUIET} > div[role="menu"] { visibility: hidden !important; }
body.${QUIET} div[role="main"]:not(#gb-snap) { pointer-events: none !important; }
body:is(.${QUIET}, .${QUIET_TOAST}) div[role="alert"] { visibility: hidden !important; }
`;
  document.head.append(st);
}

/*
 * The user is busy while they press keys, click or scroll, and Gmail while
 * it moves to another page. A label fill takes Gmail away for a couple of
 * seconds, so it waits until both have been still for QUIET_MS.
 */
const QUIET_MS = 2000;
let lastInput = 0;
let tracking = false;
export function trackInput() {
  if (tracking) return;
  tracking = true;
  lastInput = Date.now();
  const on = (e: Event) => {
    if (!e.isTrusted) return;
    lastInput = Date.now();
    // A newer click: the one kept off during a fill is no longer wanted.
    if (e.type === 'pointerdown') kept = null;
  };
  for (const type of ['keydown', 'pointerdown', 'wheel']) addEventListener(type, on, { capture: true, passive: true });
  addEventListener('hashchange', () => (lastInput = Date.now()));
}
/**
 * A key the label picker took for itself (it stops every key while it is
 * open, so the listener above never sees them): the user is not still.
 */
export function noteInput() {
  lastInput = Date.now();
}
/** How long the user has kept still (no key, click or wheel, no new page). */
export const stillFor = () => Date.now() - lastInput;
/*
 * Gmail has one Undo, and a fill takes it: a z then found the fill's and did
 * nothing. e on a bundle's last email, 2s to look at the next bundle, z: the
 * email stayed archived (2026-12-22, Q195). The user's Undo goes first.
 */
const theirUndo = () => !labelToastHidden() && undoOffered();
const still = () =>
  Date.now() - lastInput >= QUIET_MS && !theirUndo() && !scanning.peek() && !emailOpen() && !listLoading() && !snapshotUp() && !menuOpen() && !document.body.classList.contains('gb-lp') /* our label picker (l) is up */ && visibleRows().length > 0;
async function quietMoment(ready: () => boolean, maxMs = 5 * 60_000): Promise<boolean> {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    if (still() && ready()) return true;
    await wait(250);
  }
  return false;
}

/** A fill is under way (keys wait for it); `swapping` while the label is off. */
let filling = false;
let swapping = false;
export const fillingLabel = () => filling;
let fillEnded: () => void = () => {};
let fillEnd: Promise<void> = Promise.resolve();
/** Resolves once the fill under way (if any) is done. */
export const fillDone = () => (filling ? fillEnd : Promise.resolve());
export const swappingLabel = () => swapping;

/*
 * While the label is off, nothing may take Gmail elsewhere: the label menu
 * would close with the label still off. That is a fraction of a second, and
 * a click then is dropped rather than risk it.
 */
const SHIELD = ['pointerdown', 'mousedown', 'mouseup', 'click'];
/** The last click it kept off, on what: done once the fill is (Compose, the search box: nothing happened, Q270). */
let kept: HTMLElement | null = null;
function clickKept() {
  const el = kept;
  kept = null;
  if (!el?.isConnected) return;
  dbg('relabel: the click made meanwhile', el.tagName, el.className);
  el.closest<HTMLElement>('input, textarea, button, a, [tabindex]')?.focus();
  press(el);
}
/*
 * Not one on a bundle in the panel: it shows at once and Gmail goes there
 * after the fill anyway (pauseNav). It was dropped too, and the click did
 * nothing (QA 2026-12-22, Q266).
 */
const onBundle = (e: Event) => e.composedPath().some((n) => n instanceof HTMLElement && n.classList.contains('bun') && n.dataset.key !== undefined);
const shield = (e: Event) => {
  if (!e.isTrusted || onBundle(e)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const on = e.composedPath()[0];
  if (e.type === 'click') kept = on instanceof HTMLElement ? on : on instanceof Element ? on.closest<HTMLElement>('button, [role="button"], a') : null;
};
/** Closing the tab in that moment would leave them without it: the browser asks first. */
const stay = (e: BeforeUnloadEvent) => e.preventDefault();
function shieldOn(on: boolean) {
  swapping = on;
  (on ? addEventListener : removeEventListener)('beforeunload', stay as EventListener);
  for (const t of SHIELD) (on ? addEventListener : removeEventListener)(t, shield, true);
}

/**
 * Gmail's toast of a fill is hidden but still offers Undo: z then would take
 * the label off again. The key layer keeps z from Gmail meanwhile.
 */
export const labelToastHidden = () => document.body.classList.contains(QUIET) || document.body.classList.contains(QUIET_TOAST);

const toastText = () => document.querySelector('div[role="alert"]')?.textContent ?? '';
/** Keep Gmail's last toast of the fill hidden until it goes or another one comes. */
function quietToastAfter() {
  const text = toastText();
  if (!text.trim()) return;
  document.body.classList.add(QUIET_TOAST);
  const end = Date.now() + 15_000;
  const t = setInterval(() => {
    const a = document.querySelector<HTMLElement>('div[role="alert"]');
    if (Date.now() < end && a && a.getClientRects().length > 0 && toastText() === text) return;
    clearInterval(t);
    document.body.classList.remove(QUIET_TOAST);
  }, 150);
}

const checkbox = (r: HTMLElement) => r.querySelector<HTMLElement>('[role="checkbox"]');
const rowId = (r: HTMLElement) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? null;

function press(el: HTMLElement) {
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}

const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((e) => e.offsetParent !== null && e.getAttribute('title') === label);
const menuOpen = () => [...document.querySelectorAll('[role="menuitemcheckbox"]')].some((e) => (e as HTMLElement).offsetParent !== null);

/** Open Gmail's label menu (l) on the ticked rows and find the label in it. */
async function openMenuItem(label: string): Promise<HTMLElement | null> {
  // Gmail opens it at once; with its shortcuts off it never comes, and the view waits meanwhile.
  if (!(await sendMenuL(1000))) return null;
  let item = menuItem(label);
  if (!item) {
    // A long label list: type the name into the menu's filter box.
    const input = document.activeElement;
    if (input instanceof HTMLInputElement) {
      input.value = label;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await until(() => !!menuItem(label), 1500);
      item = menuItem(label);
    }
  }
  return item ?? null;
}

/*
 * Escape sent to the page body never closed Gmail's menu (it closes on
 * Escape only from its own filter box): once the fill was done and its menu
 * no longer hidden, Gmail's old label menu was left on screen (Jay
 * 2026-12-17, "after a few l"). The picker's way closes it.
 */
async function closeMenu() {
  await closeGmailMenu();
}

/*
 * Gmail's Undo on offer as it was last asked to change the label. The fill's own offer can come after the
 * fill: an e right then took it for its own, and the z after it was dropped (QA 2026-12-23, Q309).
 */
let offerBefore: Element | null = null;
const undoLink = () => document.getElementById('link_undo');
const change = (item: HTMLElement) => {
  offerBefore = undoLink();
  press(item);
};

/** Set the label on the ticked rows to on or off. Gmail applies a click at once. */
async function setLabel(label: string, on: boolean): Promise<boolean> {
  const item = await openMenuItem(label);
  if (!item) {
    await closeMenu();
    return false;
  }
  const isOn = item.getAttribute('aria-checked') === 'true';
  if (isOn !== on) change(item);
  await wait(250);
  await closeMenu();
  // Read it back from a fresh menu.
  const check = await openMenuItem(label);
  const ok = check?.getAttribute('aria-checked') === (on ? 'true' : 'false');
  await closeMenu();
  return ok;
}

/**
 * Take the label off the ticked rows and put it back. Gmail applies a click
 * at once and closes its menu (live, 2026-12-14): it is put back from the
 * same menu if it is still open, else from a fresh one. `removed` says the
 * label may be off, so it is never left that way unchecked.
 */
async function swapLabel(label: string): Promise<{ removed: boolean; ok: boolean }> {
  const item = await openMenuItem(label);
  if (!item) {
    await closeMenu();
    return { removed: false, ok: false };
  }
  const state = () => menuItem(label)?.getAttribute('aria-checked');
  let removed = false;
  shieldOn(true);
  try {
    if (state() === 'true') {
      change(item);
      removed = true;
      // Off in the menu, or the menu closed with the click.
      await until(() => state() !== 'true', 1500);
      await wait(120);
    }
    let again: HTMLElement | null = menuItem(label) ?? null;
    if (!again) again = await openMenuItem(label);
    if (again && again.getAttribute('aria-checked') !== 'true') {
      change(again);
      removed = true;
      await until(() => state() !== 'false', 1500);
    }
  } finally {
    shieldOn(false);
  }
  await wait(120);
  await closeMenu();
  // Read it back from a fresh menu.
  const check = await openMenuItem(label);
  const ok = check?.getAttribute('aria-checked') === 'true';
  await closeMenu();
  return { removed, ok };
}

/** Gmail takes longer the more there are (82 were ~14s without their label, live 2026-12-22, Q205): a few at a time. */
const AT_ONCE = 10;
export async function fillLabel(label: string, threads: IncludedThread[]): Promise<boolean> {
  for (let i = 0; i < threads.length; i += AT_ONCE) if (!(await fillSome(label, threads.slice(i, i + AT_ONCE)))) return false;
  return threads.length > 0;
}

async function fillSome(label: string, threads: IncludedThread[]): Promise<boolean> {
  installStyle();
  const ids = new Set(threads.map((t) => t.id));
  const targets = () => visibleRows().filter((r) => ids.has(rowId(r) ?? ''));
  // In the list on screen: the bundle shows them by subject meanwhile (includeMissed).
  // And a list that keeps them while the label is off (labelFillSafe).
  // Not once the user changed a label on them, or undid it: z in No label took
  // the label off, and a fill asked for just before put it on again (Q169).
  const asked = Date.now();
  const here = () => targets().length === ids.size && labelFillSafe(label) && !threads.some((t) => labelsChangedSince(t.id, asked));
  if (!(await quietMoment(here)) || scanning.peek()) return false;
  // The view stays as it is, under a copy of itself, with its header and
  // place in the panel; the ticks and Gmail's menu happen under it.
  const view = { key: activeKey.peek(), all: allKey.peek() };
  syncHome();
  if (!freezeList(shownKey.peek() ?? '__list', listHash(), !isInboxView(), shownKey.peek() !== null)) return false;
  heldView.value = view;
  scanning.value = true;
  filling = true;
  fillEnd = new Promise((res) => (fillEnded = res));
  pauseNav(true);
  document.body.classList.add(QUIET);
  const name = label.split('/').pop();
  let ok = false;
  let removed = false;
  let frozen = true;
  /*
   * The user can still go somewhere. A bundle picked in the panel shows at
   * once and Gmail goes there when the fill is done (pauseNav). Anywhere
   * else (Gmail's sidebar, its search): the fill stops, unless the label is
   * off already, and nobody is pulled back.
   */
  let away = false;
  const onHash = () => {
    if (away) return;
    away = true;
    // Before the watcher's own listener (capture runs first): the copy of
    // the view goes, so the place the user went gets its usual snapshot.
    frozen = false;
    cancelPending();
    holdSnapshot(false);
    heldView.value = null;
    dropSnapshot(false);
    dbg('relabel: the user went elsewhere, stopping');
  };
  addEventListener('hashchange', onHash, true);
  const picked = () => away || !!pendingKey();
  try {
    // Tick exactly these conversations.
    for (const r of visibleRows()) {
      const c = checkbox(r);
      const want = ids.has(rowId(r) ?? '');
      if (c && (c.getAttribute('aria-checked') === 'true') !== want) press(c);
    }
    await wait(60);
    if (picked() || !here()) return false;
    ({ removed, ok } = await swapLabel(label));
    if (removed && !ok && !away) ok = await setLabel(label, true); // once more: never leave it off
    dbg('relabel', label, threads.length, removed, ok);
    if (removed && !ok && !away) {
      frozen = false;
      holdSnapshot(false);
      heldView.value = null;
      dropSnapshot(true);
      await rowsOut(visibleRows());
      showNote(`Couldn't put the ${name} label back. Please check those emails.`, '!');
      setTimeout(rowsIn, 4000);
    }
    return ok;
  } finally {
    removeEventListener('hashchange', onHash, true);
    if (!away) {
      for (const r of visibleRows()) {
        const c = checkbox(r);
        if (c?.getAttribute('aria-checked') === 'true') press(c);
      }
    }
    pauseNav(false);
    // A bundle picked (or passed over with the arrow keys) meanwhile is on screen, under its own copy.
    // (Passed back over this bundle: the preview let go, heldView is null, and this copy goes as usual.)
    const nowHeld = heldView.peek();
    const moved = away || !!pendingKey();
    if (nowHeld && nowHeld !== view) frozen = false;
    if (pendingKey()) {
      // Gmail goes there now.
      frozen = false;
      // (After what left this list's copy: the next read sends that, then goes.)
      if (!owesHere()) flushPending();
    }
    if (frozen) {
      // Gmail's list under the copy is the same one: it takes over.
      holdSnapshot(false);
      heldView.value = null;
      dropSnapshot(true);
    }
    if (removed && undoLink() === offerBefore) noteOwnUndo();
    quietToastAfter();
    // Its menu back late, with the focus in its box, took the user's next keys (Q330).
    if (!away) guardLateMenu();
    document.body.classList.remove(QUIET);
    filling = false;
    fillEnded();
    scanning.value = false;
    if (moved && !away) readSoon();
    // Gone elsewhere since: that was what they wanted last.
    if (moved) kept = null;
    clickKept();
  }
}
