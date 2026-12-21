/**
 * Settings sync across the user's browsers, keyed per Gmail account; the
 * last-seen inbox snapshot stays on this machine so the panel paints at once.
 */
import { storage } from 'wxt/utils/storage';
import { effect, type Signal } from '@preact/signals';
import type { WxtStorageItem } from 'wxt/utils/storage';
import { DEFAULT_SETTINGS, type BundleSettings, type RowData } from './bundles/group';
import { DEFAULT_PREFS, inboxRows, inboxSeenAt, liveCounts, prefs, settings, type UiPrefs } from './state';
import { accountIndex } from './gmail-dom/nav';
import { homeCopies, restoreHomeCopies, restoreRowCopies, rowCopies, rowCopiesTaken } from './gmail-dom/snapshot';
import { EMAIL, accountFromTitle } from './account';

/** The signed-in address: Gmail's account button, else the tab title. */
export function accountKey(): string {
  // Its label is "Google Account: Name (address)" in English; other languages still hold the address.
  const btn = (document.querySelector('a[aria-label^="Google Account"]') ?? document.querySelector('header a[aria-label*="@"], a.gb_C[aria-label*="@"]'))?.getAttribute('aria-label') ?? '';
  const fromBtn = btn.match(EMAIL);
  return (fromBtn?.[fromBtn.length - 1]?.toLowerCase() ?? accountFromTitle(document.title) ?? `u${accountIndex()}`).toLowerCase();
}

/**
 * Reloading the extension leaves Gmail tabs that were already open running
 * the old script, whose storage calls then throw "Extension context
 * invalidated" (they show in the extension's error list).
 * Nothing can be saved from there any more, so drop the error quietly.
 */
export function quiet(p: Promise<unknown>): void {
  p.catch(() => {});
}

export async function loadAndPersist(account: string) {
  const sItem = storage.defineItem<BundleSettings>(`sync:settings:${account}`, { fallback: DEFAULT_SETTINGS });
  const pItem = storage.defineItem<UiPrefs>('sync:prefs', { fallback: DEFAULT_PREFS });
  const rItem = storage.defineItem<{ at: number; rows: RowData[] } | null>(`local:inbox:${account}`, { fallback: null });

  const cItem = storage.defineItem<{ id: string; html: string }[] | null>(`local:rowcopies:${account}`, { fallback: null });
  const hItem = storage.defineItem<{ hash: string; rows: { id: string; html: string }[] } | null>(`local:homecopies:${account}`, { fallback: null });
  // Home's count is read from Home's own list: kept, so a reload on another view still shows it.
  const nItem = storage.defineItem<{ total: number; unread: number } | null>(`local:homecount:${account}`, { fallback: null });
  const [s, p, r, c, h, n] = await Promise.all([sItem.getValue(), pItem.getValue(), rItem.getValue(), cItem.getValue(), hItem.getValue(), nItem.getValue()]);
  if (n && !liveCounts.peek().home) liveCounts.value = { ...liveCounts.peek(), home: n };
  if (Array.isArray(c)) restoreRowCopies(c);
  if (h) restoreHomeCopies(h);
  settings.value = { ...DEFAULT_SETTINGS, ...s };
  prefs.value = { ...DEFAULT_PREFS, ...p };
  if (r && !inboxRows.value.length) {
    inboxRows.value = r.rows;
    inboxSeenAt.value = r.at;
  }

  syncTo(sItem, settings, DEFAULT_SETTINGS);
  syncTo(pItem, prefs, DEFAULT_PREFS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const rows = inboxRows.value;
    const at = inboxSeenAt.value;
    clearTimeout(timer);
    if (at) timer = setTimeout(() => quiet(rItem.setValue({ at, rows })), 1000);
  });
  // The rows' copies (Jay's pick A, 2026-12-18): a bundle's first visit after
  // a reload shows at once. On this computer only, like the counts above.
  let ctimer: ReturnType<typeof setTimeout> | undefined;
  const saveCopies = () => {
    clearTimeout(ctimer);
    ctimer = undefined;
    const list = rowCopies();
    if (list.length) quiet(cItem.setValue(list));
    const home = homeCopies();
    if (home) quiet(hItem.setValue(home));
  };
  effect(() => {
    if (!rowCopiesTaken.value) return;
    if (!ctimer) ctimer = setTimeout(saveCopies, 5000);
  });
  addEventListener('pagehide', () => ctimer && saveCopies());

  let savedHome = JSON.stringify(n);
  effect(() => {
    const home = liveCounts.value.home;
    const json = JSON.stringify(home ?? null);
    if (!home || json === savedHome) return;
    savedHome = json;
    quiet(nItem.setValue(home));
  });

}

/** Pause before a change is saved: a burst of changes is one write. */
const SAVE_MS = 400;

/*
 * Save a synced value when it really changed, a moment after the last
 * change, and only that one item. chrome.storage.sync takes 120 writes a
 * minute; past that every save is refused until the minute is over
 * (QA D45: one pin or resize used to write both items, and a value that
 * came in from another tab was written straight back).
 */
function syncTo<T extends object>(item: WxtStorageItem<T, Record<string, unknown>>, sig: Signal<T>, defaults: T) {
  let saved = JSON.stringify(sig.peek());
  let pending: T | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    const v = pending;
    pending = null;
    quiet(item.setValue(v));
  };
  effect(() => {
    const v = sig.value;
    const json = JSON.stringify(v);
    if (json === saved) return;
    saved = json;
    pending = v;
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_MS);
  });
  // Leaving the page: save what is still waiting.
  addEventListener('pagehide', flush);
  // Another tab or browser changed it: take it, without saving it back.
  item.watch((v) => {
    if (!v) return;
    const next = { ...defaults, ...v };
    saved = JSON.stringify(next);
    pending = null;
    clearTimeout(timer);
    sig.value = next;
  });
}
