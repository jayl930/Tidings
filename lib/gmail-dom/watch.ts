import { dbg, lap, lapStart, laps, slow } from '../debug';
/**
 * Watches Gmail's main area and keeps our state in step: inbox rows, which
 * bundle is on screen, live counts, and whether an email is open.
 * One observer on Gmail's main area, debounced to one read per frame.
 */
import { batch } from '@preact/signals';
import { qa, visibleRows } from './selectors';
import { closeReopened, noteClose, notePick, outSinceUndo, wentOut, emailOpen, shownEmailPane, healPaneHeight, holdReader, holdReaderFor, paneHoldsEmail, readerHeldLong, releaseReaderHold, readerRoot, splitPane, syncEmptyPane, unwantedReopen, watchPicks, watchSelection } from './reader';
import { cursorJumping, cursorTo } from './cursor';
import { sendPageKey } from '../probe/observe';
import { markReadOnOpen, toastIsOurMark } from './markRead';
import { syncReadTop } from './readTop';
import { syncHome, syncHomeIfMoved } from '../home/view';
import { stillHome, trackHomeFacts } from '../home/homeCount';
import { onlyHover } from './hover';
import { capture, captureSoon, checkSwap, dropSnapshot, gateSwap, hideUnder, holdSnapshot, holdUntilSearched, listScroller, listViewTop, nextSnapshotBringsBack, nextSnapshotScrolled, noteFrame, riseSnapshot, noteMainBox, onSwap, relabelCopies, rowId, showSnapshot, shownIds, snapshotHereOnce, widenSnapshot, snapshotUp } from './snapshot';
import { stopStep } from './readMotion';
import { freezePane, justLeftPane, paneFrozen, unfreezePane, watchRowSwitch } from './paneFreeze';
import { isOut, stopBackInWatch } from '../keys/rowOut';
import { clearingNow, askedForOthers, leftBefore, noteUndoAsked, undoIsAbout, undoRows } from './undoOffer';
import { forgetListDrift, noteListDrift } from './listDrift';
import { noteKeptEmail } from './keptEmail';
import { readVisibleRows, SYSTEM_CHIPS } from './rows';
import { sawLabels } from '../labelLog';
import { bundleQuery, endPreview, flushPending, go, goAgain, goFirst, labelTerm, listWidened, noteWidened, ownHashChange, pendingKey, searchHash, setBeforeGo, setNavHooks } from './nav';
import { activeKey, allKey, backSoon, bundles, heldView, inboxRows, inboxSeenAt, inboxTotal, inboxUnread, liveCounts, prefs, railOverride, readerOpen, scanning, settings, splitView } from '../state';
import { HOME_KEY, NO_LABEL_KEY, type IncludedThread, type RowData } from '../bundles/group';

import { listHash, threadInHash } from './hash';
import { gmailMain } from './layout';
import { isInboxName, navLink } from './system';

export { listHash, threadInHash, viewHash } from './hash';

export function normHash(h: string): string {
  try {
    return decodeURIComponent(h.replace(/\+/g, ' ')).toLowerCase().trimEnd();
  } catch {
    return h.toLowerCase().trimEnd();
  }
}

export function isInboxView(h = location.hash): boolean {
  return inboxTab(h) !== null;
}

/*
 * Gmail's sectioned inbox types (Important first, Unread first, Starred
 * first, Priority Inbox, Multiple Inboxes): #inbox shows a few sections, each
 * with its first rows and its own pager ("1–3 of 3", then "1–10 of 147"). It
 * is not a page of the inbox: read as one, the panel took the first
 * section's 3 as the whole inbox and every other bundle left it (live
 * 2026-12-20, Important first). The inbox is read from its search instead.
 */
export function inboxSectioned(): boolean {
  const main = [...document.querySelectorAll<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)')].find((m) => m.offsetParent !== null);
  if (!main) return false;
  return [...main.querySelectorAll('.ae4')].filter((s) => s.querySelector('tr.zA') && (s as HTMLElement).offsetParent !== null).length > 1;
}

/** The whole inbox as Gmail's search lists it, in pages, whatever the inbox type. */
export const INBOX_SEARCH = '#search/in%3Ainbox';
export function isInboxSearch(h = location.hash): boolean {
  return /^#search\/in:inbox(\/p\d+)?$/.test(normHash(listHash(h)));
}

/** Gmail's inbox category tabs (Primary is #inbox). */
export const CATEGORY_TABS = ['social', 'promotions', 'updates', 'forums'] as const;

/**
 * Which part of the inbox a hash shows: '' for the inbox (or its Primary
 * tab), a category name for another tab (#category/social), null for
 * anything else. With tabs, each tab lists only its own mail, while bundle
 * searches (in:inbox) cover all of them, so every tab counts.
 */
export function inboxTab(h = location.hash): string | null {
  const l = listHash(h);
  if (l === '' || l === '#' || l === '#inbox' || /^#inbox\/p\d+$/.test(l)) return '';
  const m = l.match(/^#category\/([a-z]+)(?:\/p\d+)?$/);
  return m && (CATEGORY_TABS as readonly string[]).includes(m[1]!) ? m[1]! : null;
}

/** Gmail shows its inbox category tabs (Primary, Social...). */
export function inboxHasTabs(): boolean {
  return !!document.querySelector('div[role="main"] [role="tablist"]');
}

/** Which bundle's search is on screen, if any. */
let seen: { key: string; hash: string; at: number } | null = null;
/** Every bundle's search shown so far, and its bundle. */
const searched = new Map<string, string>();
export function keyForHash(h = location.hash): string | null {
  // Gmail's Trash-and-Spam rerun is not the bundle: don't count it, and let
  // a click on the bundle run the real search again.
  if (listWidened(listHash(h))) return null;
  const l = normHash(listHash(h));
  for (const b of bundles.value) {
    const bh = normHash(searchHash(b.query));
    if (l !== bh && !l.startsWith(bh + '/p')) continue;
    searched.set(l, b.key);
    return (seen = { key: b.key, hash: l, at: Date.now() }).key;
  }
  // The plain label search (a bookmark, or before missed mail was added) is still that bundle,
  // and so is its search with mail added by subject whose label was filled in since.
  for (const b of bundles.value) {
    if (b.kind !== 'label' || !b.label) continue;
    if (labelSearch(l, b.label)) return b.key;
  }
  // A bundle just emptied (Shift+E, or e on its last mail) leaves the list
  // while its search is still on screen: it stays the active bundle until the
  // next list takes over, or the header blinked out for a few frames (QA 2026-12-12).
  if (seen && seen.hash === l && Date.now() - seen.at < 1500) return seen.key;
  // Longer while Gmail's list still has an email our count missed: taken for no bundle, e on it only took
  // its Inbox chip off, as on Home, and stayed on the empty list (QA 2026-12-23, Q310).
  // (Also when a z led back to it.)
  if (searched.has(l) && normHash(listHash(location.hash)) === l && visibleRows().some((r) => !isOut(r))) return searched.get(l)!;
  return null;
}

/** `l` (normHash'd) is the label's bundle search: plain, or with conversations added by subject. */
function labelSearch(l: string, label: string): boolean {
  const bh = normHash(searchHash(bundleQuery(label)));
  if (l === bh || l.startsWith(bh + '/p')) return true;
  return l.startsWith(normHash(searchHash(`in:inbox (${labelTerm(label)} OR subject:`)));
}

/*
 * Filling a label in takes it off for a moment (lib/keys/relabel). In a list
 * that finds its rows by that label (a search of the user's own, View all,
 * a Home section) the rows then leave the list and the label can't be put
 * back: on real mail a conversation lost its label that way (QA 2026-12-14,
 * D31). Only our own lists that keep them without it: the inbox, a bundle
 * that doesn't search for the label, or the label's bundle while it also
 * finds them by subject.
 */
export function labelFillSafe(label: string, h = location.hash): boolean {
  if (isInboxView(h)) return true;
  if (!ourList(h)) return false;
  const l = normHash(listHash(h));
  if (l.startsWith(normHash(searchHash(`in:inbox (${labelTerm(label)} OR subject:`)))) return true;
  const name = label.toLowerCase();
  return !l.includes(normHash(labelTerm(label))) && !l.includes(`label:"${name}`) && !l.includes(`label:${name}`);
}

/** A list of ours (a bundle, its View all, Home), not one of Gmail's own. No side effects, unlike keyForHash. */
export function ourList(h: string): boolean {
  const l = normHash(listHash(h));
  const is = (q: string) => {
    const bh = normHash(searchHash(q));
    return l === bh || l.startsWith(bh + '/p');
  };
  return bundles.value.some((b) => is(b.query) || (b.kind === 'label' && !!b.label && labelSearch(l, b.label)) || (!!b.allQuery && is(b.allQuery)));
}

/** The label bundle whose View all search (no in:inbox) this hash shows, if any. */
export function allKeyForHash(h = location.hash): string | null {
  if (listWidened(listHash(h))) return null;
  const l = normHash(listHash(h));
  for (const b of bundles.value) {
    if (b.kind !== 'label' || !b.allQuery) continue;
    const bh = normHash(searchHash(b.allQuery));
    if (l === bh || l.startsWith(bh + '/p')) return b.key;
  }
  return null;
}

const strip = ({ el: _el, ...r }: ReturnType<typeof readVisibleRows>[number]): RowData => r;

/*
 * Right after the hash changes, Gmail still shows the previous list until the
 * new results arrive. Counting then gave the new bundle the old bundle's
 * numbers for a moment (Home showed 3 instead of 1). So remember what was on
 * screen when the hash changed, and don't read until it changes.
 */
let staleSig: string | null = null;
let staleUntil = 0;
/** How long the next navigation may keep showing the old list (see slowNextList). */
let nextStaleMs = 3000;
let staleRow: Element | null = null;
/** Its rows, and the conversation each one held. */
let staleRows = new Map<Element, string>();
/*
 * Gmail can still take rows out of the list being left: the row an Undo had
 * put back, ~0.3s after our search for it began, or one just archived. That
 * is not the new list. Taken for it, the copy went, the list was blank, and
 * the copy put up again started at the top of a list scrolled down (live
 * 2026-12-22, Q175).
 */
const onlyFewer = () => {
  const rows = visibleRows();
  return rows.length > 0 && rows.length < staleRows.size && rows.every((r) => staleRows.get(r) === (rowId(r) ?? ''));
};
/** From when a list drawn afresh with the same conversations counts as the new one. */
let redrawnFrom = 0;
/*
 * Gmail can take far longer than 3s to answer (live 2026-12-22, Q152: 10s for
 * an inbox page). The wait ended after 3s all the same, and the list still on
 * screen was read as the new one: Refresh counted page 1 again as page 2 and
 * dropped the other 93 conversations, and a bundle took the inbox's 100 rows
 * for its own. While the very rows last read there still stand, Gmail has not
 * answered. (Rows drawn since may be the new list already, drawn before we
 * saw the hash change: those keep the 3s.)
 */
const SLOW_LIST_MS = 20000;
/** The first row of the list as last read. */
let readRow: Element | null = null;
/** The rows of the bundle on screen, as last read (viewSig). */
let bundleSig = '';

/*
 * Gmail's first search after a page load is slow: Home's results came 3 to 9
 * seconds after the inbox (measured 2026-12-12). With the usual 3s wait the
 * inbox rows were then taken for Home's: laid out as Home's sections, counted
 * as Home, and dropped from the inbox as "archived" when Home's real rows came.
 */
export function slowNextList(ms: number) {
  nextStaleMs = ms;
}
let lastList = listHash();
/** Conversations shown in the current list since we got here. */
const seenInView = new Set<string>();

function viewSig(): string {
  const rows = visibleRows();
  if (rows.length) return rows.map((r) => r.querySelector('[data-thread-id],[data-legacy-thread-id]')?.getAttribute('data-thread-id') ?? r.textContent?.slice(0, 40)).join('|');
  return gmailSaysNoResults() ? 'none' : '';
}

/*
 * Gmail's < > to a page of this list not shown before: its copy is the page
 * being left, as Gmail's own inbox keeps it until the next page comes. Without
 * this the copy was the bundle's inbox mail: on a pinned bundle's View all,
 * Older showed the 18 inbox rows for a second, then page 2 (live 2026-12-21).
 */
function pageTurnIds(from: string, to: string): string[] | undefined {
  const list = (h: string) => normHash(h).replace(/\/p\d+$/, '');
  const page = (h: string) => +(/\/p(\d+)$/.exec(h)?.[1] ?? 1);
  // Only a page turn: the same search spelled again (an Undo's '+') is not one.
  if (page(from) === page(to) || list(from) !== list(to) || shownIds(to)) return undefined;
  return shownIds(from);
}

/** Called on every hash change, before Gmail has drawn the new list. */
function markNav(to = location.hash) {
  const here = listHash(to);
  if (here === lastList) return;
  // Keep a copy of the list we are leaving, unless Gmail never drew it.
  if (staleSig === null && !emailOpen()) capture(lastList, !isInboxView(lastList), ourList(lastList));
  const ids = pageTurnIds(lastList, here);
  /*
   * e on the open email, then another bundle within ~0.2s: this list was not
   * read again in between, so the email still counted as in it. Back there,
   * the copy showed it for seconds and Gmail was asked three times (QA 2026-12-22, Q243).
   */
  const left = keyForHash(lastList);
  const out = left && left !== HOME_KEY ? [...seenInView].filter(outSinceLabel) : [];
  if (out.length) dropGone([...seenInView].filter((id) => !out.includes(id)).map((id) => ({ id })), left!);
  const sameList = normHash(here) === normHash(lastList); // the same search spelled again: Gmail may draw nothing
  // z while reading, then another list at once: the email on its way back goes with the list left. Its copy stood over the new one for seconds (QA 2026-12-22, Q244).
  if (!sameList && returning) {
    returning();
    returning = null;
  }
  lastList = here;
  const key = keyForHash(to);
  // Gmail's list as it is now, for telling the next one from it. Read before the
  // copy goes in: after it, the page is laid out once more to answer (Q200).
  const rows = visibleRows(), sig = viewSig();
  // The snapshot stands in for a list. A hash that opens a conversation shows
  // the email (or a list we can't see under it): never draw rows over that.
  const splitBack = backInSplit && Date.now() - backInSplit < 1000 && !!splitPane();
  backInSplit = 0;
  if (key && (threadInHash(to) || (emailOpen() && !splitBack))) dbg('no snapshot for', key, ': a conversation is open');
  else if (key && showSnapshot(key, here, { ids })) {
    dbg('snapshot for', key);
    // Its header and place in the panel change with its rows, in this frame:
    // left to the next read, the header came a frame or two after the rows (live, QA 2026-12-14).
    showView(key, null);
  } else if (key) dbg('no snapshot for', key);
  else {
    // View all of a pinned bundle: keep a list on screen while Gmail searches.
    const all = allKeyForHash(to);
    if (all && !threadInHash(to) && !emailOpen() && showSnapshot(all, here, { viewAll: true, ids })) {
      dbg('snapshot for view all', all);
      showView(null, all);
    }
  }
  pollAfterNav();
  seenInView.clear();
  staleSig = sig;
  // A list Gmail drew afresh counts as new even with the same conversations (a
  // Home that holds the whole inbox): at once on the long wait, else after 3s
  // (Gmail also draws the old list again, a row marked read say).
  staleRow = rows[0] ?? null;
  staleRows = new Map(rows.map((r) => [r, rowId(r) ?? '']));
  redrawnFrom = Date.now() + (nextStaleMs > 3000 ? 0 : nextStaleMs);
  staleUntil = Date.now() + (staleRow && staleRow === readRow && !sameList ? Math.max(nextStaleMs, SLOW_LIST_MS) : nextStaleMs);
  nextStaleMs = 3000;
}

let rescan: () => void = () => {};
/** Read the page again in the next frame. */
export const readSoon = () => rescan();
/** Undo while reading in the right split: the list beside the email gets its snapshot too. */
let backInSplit = 0;

function showView(key: string | null, all: string | null) {
  batch(() => {
    activeKey.value = key;
    allKey.value = all;
  });
}

let snapPoll: ReturnType<typeof setInterval> | undefined;
let navReady = false;
/*
 * Gmail sometimes brings back a list it drew before without any change our
 * observer sees, so a snapshot could sit there until the 3s stale timeout,
 * and Home's sections came a beat after its rows (2026-12-08). After every
 * navigation, look every 40ms until the new list is in (or 4s pass).
 */
/** When Gmail was last sent to a list; it is loading it until the list is in (or LOAD_MS pass). */
let navAt = 0;
const LOAD_MS = 4000;
/** When the hash last went to a list (not an open conversation). */
let listNavAt = 0;
function gmailLoading(): boolean {
  return !navReady && Date.now() - navAt < LOAD_MS;
}

/** Asked before Gmail goes on from a list to the bundle clicked meanwhile; false waits. */
let beforeLeave: (() => boolean) | null = null;
export function setBeforeLeave(fn: (() => boolean) | null) {
  beforeLeave = fn;
}

function pollAfterNav() {
  clearInterval(snapPoll);
  navReady = false;
  navAt = Date.now();
  const end = Date.now() + 4000;
  snapPoll = setInterval(() => {
    if ((navReady && !snapshotUp()) || Date.now() > end) return clearInterval(snapPoll);
    rescan();
  }, 40);
}
let rescanTimer: ReturnType<typeof setTimeout> | undefined;
let reopenTimer: ReturnType<typeof setTimeout> | undefined;

/** Gmail is still showing the previous list after a navigation. */
export function listLoading(): boolean {
  return viewIsStale();
}

/*
 * The rows on screen are not this label bundle's: most don't carry its label.
 * Gmail can draw the last list once more before the new one comes (a bundle
 * clicked while the page still loads), or take longer than we wait for it.
 * Taken for the bundle's, they stood under its header, and the whole bundle
 * looked missed by its search: all 82 conversations of one had their label
 * taken off and put on again, ~14s without it (live 2026-12-22, Q205).
 */
function othersRows(): boolean {
  const key = keyForHash();
  if (!key?.startsWith('label:') || threadInHash()) return false;
  const label = key.slice('label:'.length);
  // A label Gmail shows no chips for tells nothing.
  if (!inboxRows.peek().some((r) => r.labels.includes(label))) return false;
  const rows = readVisibleRows();
  return rows.length > 0 && rows.filter((r) => r.labels.includes(label)).length * 2 < rows.length;
}

function viewIsStale(): boolean {
  if (staleSig === null) return false;
  // Read again when the wait runs out, even if nothing on the page changes.
  clearTimeout(rescanTimer);
  // (and now and then meanwhile: Gmail can bring a list back with no change we see).
  const left = Math.max(0, staleUntil - Date.now());
  rescanTimer = setTimeout(() => rescan(), Math.min(left, Math.max(500, redrawnFrom - Date.now())) + 50);
  if (Date.now() <= staleUntil && viewSig() !== staleSig && (onlyFewer() || othersRows())) {
    staleSig = viewSig();
    staleRow = visibleRows()[0] ?? null;
  }
  const redrawn = Date.now() >= redrawnFrom && !!staleRow && visibleRows()[0] !== undefined && visibleRows()[0] !== staleRow && !othersRows();
  if (Date.now() > staleUntil || redrawn || viewSig() !== staleSig) {
    staleSig = null;
    staleRow = null;
    return false;
  }
  return true;
}

const isTicked = (r: HTMLElement) => r.classList.contains('x7') || r.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true';

function read() {
  // Pane, panel and list change together, in this frame (see paneHoldsEmail).
  // Rows we already took out (hidden, Gmail still archiving them) keep their
  // tick until Gmail drops them: Gmail took 1.9s for 3 rows live, and read
  // as unticked the re-open guard ran out before Gmail's selection emptied
  // and the last closed email opened by itself (live 2026-12-18, Q46).
  watchSelection(visibleRows().some(isTicked) || qa('row').some((r) => isOut(r) && r.isConnected && !r.closest('#gb-snap, .gb-row-ghost') && isTicked(r as HTMLElement)));
  lap('selection');
  // Gmail opened a mail by itself (R1): it never shows, isn't marked read, and goes again.
  const quiet = unwantedReopen() && closeReopened(() => sendPageKey('u', 'KeyU', 85, false, 'body'));
  // Gmail can bring it back again right after our u, with nothing else
  // changing on the page after it (dragging a row ticks it, and the drop
  // unticks it: two re-opens 115ms apart, live 2026-12-19). Look again once
  // the u settled, so it is closed again instead of showing when the guard ends.
  if (quiet) {
    clearTimeout(reopenTimer);
    reopenTimer = setTimeout(() => rescan(), 450);
  }
  const { open, held } = holdReader(!quiet && (emailOpen() || paneHoldsEmail()), readerOpen.peek(), () => rescan());
  lap('hold');
  syncEmptyPane(prefs.peek().hideEmptyPane, held, quiet);
  lap('empty pane');
  syncReadTop(open); // while reading: header and toolbar over the list, the pane up to the top
  lap('read top');
  healPaneHeight();
  lap('pane height');
  if (!quiet) trackOpenEmail();
  if (!quiet) markReadOnOpen(prefs.peek().markReadOnOpen !== false);
  watchLabelChips();
  lap('open email');
  const u = readInboxUnread();
  if (u !== inboxUnread.peek()) inboxUnread.value = u;
  const rowsVisible = visibleRows().length > 0;
  const key = keyForHash();
  noteMainBox();
  markNav();
  const navBefore = navAt;
  const stale = viewIsStale();
  lap('view');
  batch(() => {
    if (!open && readerOpen.peek()) railOverride.value = false;
    readerOpen.value = open;
    // Gmail re-renders the list now and then (marking a row read): keep split as long as a pane is up.
    splitView.value = open && (rowsVisible || (splitView.peek() && (!!splitPane() || readerHeldLong())));
    /*
     * Off a bundle to a Gmail list of its own (Sent, Spam, a search): until
     * Gmail draws it, the bundle's rows are still on screen. They keep their
     * header and look meanwhile. Dropped at once, for ~1s the box showed the
     * bundle's raw search and its rows Gmail's search look, with no header
     * (QA 2026-12-18, Q24).
     */
    const was = activeKey.peek();
    // Only while those rows are the bundle's: a list Gmail draws at once (its
    // Inbox, from the Mail button) had the bundle's header over it for 3s (Q26).
    const leaving = stale && !key && !!was && !open && !threadInHash(location.hash) && !allKeyForHash() && viewSig() === bundleSig;
    const now = leaving ? was : key;
    if (was !== now) dbg('activeKey', was, '→', now, location.hash);
    activeKey.value = now;
    allKey.value = now ? null : allKeyForHash();
    if (stale) return; // still the previous list: wait for Gmail
    if (key && !open && rowsVisible) bundleSig = viewSig();
    if (isInboxView() && rowsVisible && inboxSectioned()) {
      // A few rows of each section: known ones updated, new ones taken in, none dropped.
      upsertInbox();
    } else if ((isInboxView() || isInboxSearch()) && rowsVisible) {
      const rows = mergePage(readVisibleRows().map(strip).map(withLabelChanges));
      if (JSON.stringify(rows) !== JSON.stringify(inboxRows.value)) inboxRows.value = rows;
      pruneIncluded(rows);
      inboxSeenAt.value = Date.now();
      // The inbox is the source of truth again; drop per-bundle live counts.
      const lc = liveCounts.value;
      if (Object.keys(lc).some((k) => k !== 'home')) liveCounts.value = lc.home ? { home: lc.home } : {};
    } else if (rowsVisible && !open && normHash(listHash()).startsWith('#search/in:inbox ')) {
      upsertInbox();
    }
    if (key && !isInboxView()) {
      let counted: (() => void) | null = null;
      if (rowsVisible) {
        const rows = readVisibleRows();
        // has:nouserlabels matches single emails: labelled conversations can show up in No label.
        const count = () => setLive(key, key === HOME_KEY ? stillHome(rows) : key === NO_LABEL_KEY ? rows.filter((r) => !withLabelChanges(r).labels.length) : rows.filter((r) => !labelJustOff(r.id, key)));
        if (key.startsWith('label:')) counted = count;
        else count();
        trackHomeFacts(key, rows);
        if (!open) bringBackAfterClose(rows, key);
        dropGone(rows, key);
      } else if (!open && gmailSaysNoResults()) {
        setLive(key, []);
        dropGone([], key);
      }
      if (key === NO_LABEL_KEY && !open && (rowsVisible || gmailSaysNoResults())) catchUpNoLabel();
      if (key === NO_LABEL_KEY && !open && rowsVisible) fixLabelledInNoLabel();
      if (!open && (rowsVisible || gmailSaysNoResults()) && !headedElsewhere(key)) includeMissed(key);
      // Mail its search left out is asked for now, and the copy has it: the number fell and came back 0.3s later (film, QA 2026-12-23, Q303).
      if (counted && navAt === navBefore) counted();
      // Otherwise Gmail is still loading: keep the last counts.
    }
    if (rowsVisible && (!key || key === HOME_KEY) && !isInboxView() && !isInboxSearch()) trackInboxChips();
  });
  lap('signals and effects');
  // This read sent Gmail to a new list (a search again after Undo): what it read is the old one.
  // Taken as the new list's, the snapshot just put up went at once and the list was blank (QA 2026-12-17, E2).
  if (navAt !== navBefore) return;
  // Not over the previous list's rows: they are not Home's (first load, 2026-12-12).
  if (!(stale && key === HOME_KEY)) syncHome();
  lap('home');
  // A held reader (its pane empty for now) is not a list Gmail has drawn.
  const ready = !stale && (rowsVisible || (open && !held) || gmailSaysNoResults());
  if (ready) navReady = true;
  if (ready && rowsVisible) readRow = visibleRows()[0] ?? null;
  // Gmail has the list it was loading: on to a bundle clicked meanwhile.
  if (pendingKey() && (ready || !gmailLoading())) {
    // What left this list's copy leaves Gmail's list first (it calls for a read once done).
    if (ready && beforeLeave && !beforeLeave()) return;
    flushPending();
    // Its header and place in the panel stay on it: no frame of the list we passed through.
    activeKey.value = keyForHash();
    allKey.value = activeKey.peek() ? null : allKeyForHash();
    return;
  }
  // Gmail is searching a bundle's list again and it is blank: show what we
  // know of it (QA 2026-12-17). After a click on a bundle while an email was
  // open (no copy is drawn over an open email, D10), and back from an email
  // to a list Gmail searches again (← after an undo, K4).
  if (key && key !== goingEmpty && !open && !rowsVisible && !snapshotUp() && !gmailSaysNoResults() && Date.now() - listNavAt < LOAD_MS && !threadInHash() && showSnapshot(key, listHash())) {
    dbg('blank list: snapshot for', key);
  }
  // An open email is never under a snapshot: take one down at once, stale list or not.
  // In the right split the email sits beside the list, not over it (a snapshot there is the list after Undo).
  checkSwap(ready || (open && !held && !splitPane()));
  if (ready && rowsVisible && !open) {
    if (key) noteFrame();
    if (key) noteListDrift(listHash());
    else forgetListDrift();
    captureSoon(listHash(), !isInboxView(), ourList(listHash()));
  }
  // Reading in the right split: the list stands beside the email, and Gmail redraws it there too.
  if (ready && rowsVisible && open && key && splitPane()) noteListDrift(listHash());
  if (rowsVisible && open && splitPane()) noteRead();
  noteKeptEmail(listHash(), emailOpen() && !!splitPane(), ready && rowsVisible);
}

/*
 * Gmail took its whole view out and the new one is not in yet: a click on a
 * bundle with an email open in the right split (~50ms live, Q85). Before
 * this frame paints, the bundle's copy goes up and the header follows it: the
 * next read came a frame later, and that frame was a blank page.
 */
function bridgeNoView() {
  if (gmailMain()) return;
  // Gmail's < > took the view out with the new page's hash already set, and
  // its hashchange comes after a paint: 2 blank frames on a View all page
  // turn (live 2026-12-21). Its copy goes up now.
  if (listHash() !== lastList && !threadInHash()) {
    markNav();
    return;
  }
  const key = keyForHash();
  if (!key || snapshotUp() || threadInHash() || Date.now() - listNavAt >= LOAD_MS) return;
  if (!showSnapshot(key, listHash())) return;
  dbg('no view: snapshot for', key);
  activeKey.value = key;
  allKey.value = null;
}

/*
 * Gmail's own "No messages matched your search." cell (td.TC, verified
 * 2026-12-07). Zero rows alone is not enough: while a search loads, the list
 * is briefly empty too, and treating that as "nothing found" flipped a
 * working label to the wrong search form.
 */
function gmailSaysNoResults(): boolean {
  return [...document.querySelectorAll<HTMLElement>('div[role="main"] td.TC')].some((td) => td.offsetParent !== null && td.textContent!.trim().length > 0);
}

/** A mail list with nothing in it is on screen (not Settings, nor a list on its way). */
export function emptyListShown(): boolean {
  if (visibleRows().length || listLoading()) return false;
  return gmailSaysNoResults() || (location.hash.startsWith('#search/') && !threadInHash());
}

function setLive(key: string, rows: { unread: boolean }[]) {
  const c = { total: rows.length, unread: rows.filter((r) => r.unread).length };
  const prev = liveCounts.peek()[key];
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) dbg('live count', key, c);
  if (!prev || prev.total !== c.total || prev.unread !== c.unread) liveCounts.value = { ...liveCounts.peek(), [key]: c };
}


const includeTried = new Set<string>();

/*
 * The user already picked another bundle, and it waits for Gmail to bring
 * this one's list. A search of our own for this list now won over it: click A,
 * click B, and A came back for good (2026-12-22, Q181). The next visit does it.
 */
/** The user's last rows are leaving this bundle: its empty list is right, no copy with them in it (they flashed back for a frame, Q296). */
let goingEmpty: string | null = null;
export const noteGoingEmpty = (key: string | null) => {
  goingEmpty = key;
};
const headedElsewhere = (key: string) => !!heldView.peek() && heldView.peek()!.key !== key;

/*
 * The inbox showed conversations with this label that the bundle search did
 * not find (their newest email lacks the label). Add them to the bundle by
 * subject and search again. Once per label and set of conversations.
 */
function includeMissed(key: string) {
  if (!key.startsWith('label:')) return;
  const label = key.slice('label:'.length);
  if (othersRows()) return dbg('bundle search: these rows are another list’s', label);
  const found = new Set(readVisibleRows().map((r) => r.id));
  // A conversation that was in this list and went was archived, not missed.
  if (found.size >= 50) return; // a full page: the rest may be on the next one
  let s = settings.peek();
  // Added by subject, but the bundle's own search (which asks for them by
  // subject) no longer finds them: they left the inbox (archived elsewhere,
  // say). Drop them, or the subject search stays for good, with Gmail's
  // yellow marks on every row that shares a word with it (2.ko_biz, live 12-17).
  const added = s.include?.[label] ?? [];
  if (added.length && found.size < 50) {
    const b = bundles.peek().find((x) => x.key === key);
    const l = normHash(listHash());
    if (b && l === normHash(searchHash(b.query)) && added.some((t) => !found.has(t.id))) {
      const keep = added.filter((t) => found.has(t.id));
      const { [label]: _gone, ...rest } = s.include ?? {};
      dbg('bundle: added by subject, no longer in the inbox', label, added.length - keep.length);
      s = { ...s, include: keep.length ? { ...rest, [label]: keep } : rest };
      settings.value = s;
      // Our inbox copy still had them (kept from an earlier read): the bundle counted one more than it shows.
      const gone = new Set(added.filter((t) => !found.has(t.id)).map((t) => t.id));
      const kept = inboxRows.peek().filter((r) => !r.id || !gone.has(r.id));
      if (kept.length !== inboxRows.peek().length) inboxRows.value = kept;
      for (const id of gone) includeTried.add(label + '|' + id);
      // The search asked for them by subject: ask again without (Gmail's marks go with it).
      const nb = bundles.peek().find((x) => x.key === key);
      if (nb && nb.query !== b.query) goAgain(key, searchHash(nb.query));
      return;
    }
  }
  const have = s.include?.[label] ?? [];
  const candidates = inboxRows
    .peek()
    .filter((r) => r.id && r.subject && r.labels.includes(label) && !found.has(r.id) && !seenInView.has(r.id) && !have.some((t) => t.id === r.id));
  // Just brought back by Undo: Gmail's list doesn't put a conversation back
  // from Trash, but its label is fine. Run the search again rather than
  // "fix" its label with Gmail's label menu on screen (QA 2026-12-12).
  const undone = candidates.filter((r) => justUndone(r.id!));
  const missed = candidates.filter((r) => !justUndone(r.id!));
  if (undone.length) researchOnce(key, undone.map((r) => r.id!));
  // Conversations added by subject before labels were filled in: fix those too.
  if (!missed.length && !(onMissed && have.length)) return;
  const tag = label + '|' + [...have.map((t) => t.id), ...missed.map((r) => r.id)].join(',');
  if (includeTried.has(tag)) return;
  includeTried.add(tag);
  dbg('bundle search missed', label, missed.map((r) => r.subject));
  const next = [...have, ...missed.map((r) => ({ id: r.id!, subject: r.subject! }))];
  if (missed.length) {
    // Show them now, by subject: search the bundle again.
    settings.value = { ...s, include: { ...s.include, [label]: next } };
    const b = bundles.peek().find((x) => x.key === key);
    if (b) goAgain(key, searchHash(b.query));
  }
  /*
   * Then fill the label in on those conversations, so plain label:X finds
   * them. It waits for a quiet moment with them on screen and works in
   * place (lib/keys/relabel): the list stays as it is, nothing searches again.
   */
  if (onMissed) {
    void onMissed(label, next).then((ok) => {
      if (!ok) return;
      const cur = settings.peek();
      const left = (cur.include?.[label] ?? []).filter((t) => !next.some((n) => n.id === t.id));
      const { [label]: _done, ...rest } = cur.include ?? {};
      settings.value = { ...cur, include: left.length ? { ...rest, [label]: left } : rest };
    });
  }
}

/*
 * Gmail's has:nouserlabels matches single emails, like label:X does. A
 * conversation whose newer email lacks its label (a reply, say) shows up in
 * "No label" with its label chip. Fill the label in on the whole
 * conversation (as for missed label searches), so it leaves No label and
 * every search for its label finds it. Once per set of conversations.
 */
function fixLabelledInNoLabel() {
  if (!onMissed) return;
  // Not one the l picker just labelled: it shows its new label here until
  // Gmail searches again, and a fill on it ended in an error (QA Q34b).
  const now = Date.now();
  const labelled = readVisibleRows().filter(
    (r) => r.id && r.subject && r.labels.length && !(now - (pickedAt.get(r.id) ?? 0) < PICKED_MS),
  );
  if (!labelled.length || labelled.length >= 50) return;
  const tag = 'nolabel|' + labelled.map((r) => r.id + ':' + r.labels.join('+')).join(',');
  if (includeTried.has(tag)) return;
  includeTried.add(tag);
  const byLabel = new Map<string, IncludedThread[]>();
  for (const r of labelled) {
    for (const l of r.labels) {
      if (!byLabel.has(l)) byLabel.set(l, []);
      byLabel.get(l)!.push({ id: r.id!, subject: r.subject! });
    }
  }
  dbg('no label: labelled conversations', labelled.map((r) => r.labels));
  const fill = onMissed;
  void (async () => {
    for (const [label, threads] of byLabel) await fill(label, threads);
  })();
}

let onMissed: ((label: string, threads: IncludedThread[]) => Promise<boolean>) | null = null;
/** How to fix conversations a label search missed (the key layer fills the label in). */
export function setOnMissed(fn: typeof onMissed) {
  onMissed = fn;
}

/*
 * Remember what this list showed. A conversation that disappears from it
 * was archived (or moved) here: take it out of the inbox snapshot too, so
 * every bundle's count drops at once, not only this one's.
 */
const OUT_MS = 10000;
/**
 * Slid out just now, and not for a label: a mail that left one bundle for its
 * label is still in its others. Passing through one of those within 10s took
 * it for archived there: gone from every bundle, and from the inbox total,
 * until Gmail listed it again.
 */
// (A row that leaves for its label can start a few ms after the label is noted: Gmail's Labels menu on an open email.)
const outSinceLabel = (id: string) => wentOut(id, Math.min(OUT_MS, Date.now() - (labelledAt.get(id) ?? 0) - 150));
function dropGone(rows: { id: string | null }[], key: string) {
  const now = new Set(rows.map((r) => r.id).filter((x): x is string => !!x));
  const gone = [...seenInView].filter((id) => !now.has(id));
  /*
   * Archived just before this list's first read (back in a bundle, a row's
   * Archive button at once): the read never saw it, so the search seemed to
   * have missed it. The bundle was searched again by subject, and once more
   * without 3s later (2026-12-22, Q182).
   */
  for (const r of inboxRows.peek()) {
    if (r.id && !now.has(r.id) && !seenInView.has(r.id) && (outSinceLabel(r.id) || leftBefore(r.id, labelledAt.get(r.id))) && inBundle(r, key)) gone.push(r.id);
  }
  for (const id of now) seenInView.add(id);
  if (!gone.length) return;
  for (const id of gone) seenInView.delete(id);
  /*
   * One whose bundle label we took off (the l picker) left this list but not
   * the inbox: it was counted as archived, and Undo then put it back without
   * its label, so it never came back into the list (QA Q33, live 2026-12-18).
   */
  const byId = new Map(inboxRows.peek().map((r) => [r.id, r]));
  const goneSet = new Set(
    gone.filter((id) => {
      const r = byId.get(id);
      // (No label lists some with a label, for a moment: archived there, their own bundle went on counting them
      // and came up empty once it was its turn, QA 2026-12-23, Q310.)
      return !r || inBundle(r, key) || outSinceLabel(id);
    }),
  );
  if (!goneSet.size) return;
  const kept = inboxRows.peek().filter((r) => !r.id || !goneSet.has(r.id));
  if (kept.length !== inboxRows.peek().length) {
    dbg('left the list (archived here)', gone.length);
    lastDropped = { rows: inboxRows.peek().filter((r) => r.id && goneSet.has(r.id)), at: Date.now() };
    noteDroppedPlaces(inboxRows.peek(), goneSet);
    moveTotal(kept.length - inboxRows.peek().length);
    inboxRows.value = kept;
  }
}

/*
 * Home, View all, a search: Gmail keeps an archived row there and only its
 * Inbox chip goes. Nothing left the list, so the panel went on counting it
 * (Null 65, 195 in all) until the bundle was visited again (live 2026-12-22,
 * Q161). The chip tells: gone, the conversation left the inbox; back (Undo),
 * it is in it again.
 */
let chipView = '';
const chipOn = new Set<string>();
const chipGone = new Set<string>();
function trackInboxChips() {
  const view = normHash(listHash());
  if (view !== chipView) {
    chipView = view;
    chipOn.clear();
    chipGone.clear();
  }
  const gone: string[] = [];
  let back = false;
  for (const el of visibleRows()) {
    const id = el.querySelector('[data-thread-id]')?.getAttribute('data-thread-id');
    if (!id) continue;
    if ([...el.querySelectorAll('.at[title]')].some((c) => isInboxName(c.getAttribute('title')!))) {
      chipOn.add(id);
      if (chipGone.delete(id)) back = true;
    } else if (chipOn.delete(id)) {
      chipGone.add(id);
      gone.push(id);
    }
  }
  if (gone.length) dropIds(gone);
  else if (back) restoreDropped();
}

let lastDropped: { rows: RowData[]; at: number } | null = null;

/*
 * Mail left or came back to the inbox here: Gmail's inbox total, read on the
 * inbox's own page, moves with it. Left as it was, every archive in a bundle
 * read as "Counting 138 of 139 inbox emails. Refresh to count all." in the
 * panel until the next inbox visit (live 2026-12-18, Q28).
 */
function moveTotal(d: number) {
  const t = inboxTotal.peek();
  if (!d || !t || t.total === null) return;
  inboxTotal.value = { ...t, total: Math.max(0, t.total + d) };
}
/** Where each dropped conversation stood in the inbox, so Undo puts it back there, not last. */
const droppedAt = new Map<string, number>();
function noteDroppedPlaces(rows: RowData[], gone: Set<string>) {
  rows.forEach((r, i) => {
    if (r.id && gone.has(r.id)) droppedAt.set(r.id, i);
  });
}
/** Conversations Undo brought back, and when. */
const undoneAt = new Map<string, number>();
const UNDONE_MS = 60_000;
function justUndone(id: string): boolean {
  const t = undoneAt.get(id);
  return t !== undefined && Date.now() - t < UNDONE_MS;
}
const researched = new Set<string>();
/**
 * Run the bundle's search again (a new spelling, so Gmail doesn't reuse its
 * list), once per Undo. Per Undo, not per conversation: the same one archived
 * and brought back a second time stayed out of the list (QA 2026-12-14, D37).
 */
/*
 * Archived by its row's own button while another email was read: z puts the
 * row back, and the email being read stays. The one back opened in its place
 * and was marked read (film, QA 2026-12-23, Q304).
 */
const apart = new Set<string>();
export function noteRowButton(id: string | null) {
  if (!id) return;
  const open = splitPane() && emailOpen() ? openThreadId() : null;
  if (open && open !== id) apart.add(id);
  else apart.delete(id);
}
/** The email that stays open when these come back; null when the one back opens. */
function staysOpen(ids: string[]): string | null {
  const open = shownEmailPane() ? openThreadId() : null;
  return open && ids.length && !ids.includes(open) && ids.every((id) => apart.has(id)) ? open : null;
}
/** The pane shows the email coming back, or the one in it, until Gmail has its own there. */
function holdPane(ids: string[]) {
  if (freezePane(7500, ids.length === 1 ? ids[0]!.replace(/^#/, '') : undefined)) holdReaderFor(8000);
  else dbg('undo: no email to hold in the pane');
}
function researchOnce(key: string, ids: string[], reopen = false) {
  const tag = key + '|' + ids.map((id) => id + '@' + undoneAt.get(id)).join(',');
  if (researched.has(tag)) return dbg('undo: already searched again for these');
  const b = bundles.peek().find((x) => x.key === key);
  const h = b && searchHash(b.query);
  const again = h && listHash() === h ? h + '+' : h;
  if (headedElsewhere(key)) return dbg('undo: on the way to another bundle', again && goFirst(key, again) ? 'once this one is searched again' : '');
  // Reading in the right split, whoever asks: the email stays and opens again after.
  reopen ||= backEarly ? backEarly === 'reading' : !!shownEmailPane() && !!splitPane();
  const stay = backEarly ? earlyStay : staysOpen(ids);
  stopBackInWatch();
  researched.add(tag);
  if (!again) return;
  dbg('undo: search again for', ids.length, 'conversation(s) back from Undo');
  // The snapshot shows them back at once, in their places, while Gmail searches.
  // Up already when z came before Gmail's Undo (showBackEarly).
  if (!backEarly) {
    nextSnapshotBringsBack(key, ids, stay);
    nextSnapshotScrolled(key);
  }
  cursorToReturned(ids, reopen, stay);
  // Closed just now, Gmail not done with that: the copy up stays, with its cursor (made anew, that was on the first row).
  if (backEarly === 'list' && emailOpen()) backInSplit = Date.now();
  if (reopen) {
    backInSplit = Date.now();
    // The email stays on screen and the split as it is while Gmail searches.
    if (backEarly) holdReaderFor(6500);
    else {
      holdPane(ids);
      snapshotHereOnce();
    }
  }
  go(again);
}

/*
 * The real list replaced the snapshot: Gmail's cursor goes to the
 * conversation that came back, as the snapshot showed it (it went to the
 * row below, QA 2026-12-17 E2).
 */
/*
 * z while reading: the email is back in the pane on a still copy until
 * Gmail's list is searched again (~3s live). ← or Esc then closed nothing
 * the user could see for good: it opened again once the list was in
 * (QA 2026-12-22, Q232). It stays closed.
 */
let returning: (() => void) | null = null;
/** The email back from Undo stands in the pane, Gmail's own not there yet. */
export const returningShown = () => !!returning && paneFrozen();
export function closeReturning() {
  if (!returning) return;
  returning();
  returning = null;
  widenSnapshot();
  dbg('undo: the email back is closed, it stays closed');
  readSoon();
}
function cursorToReturned(ids: string[], reopen: boolean, stay: string | null = null) {
  const want = new Set(ids);
  const aim = stay ? new Set([stay]) : want;
  // Once: 9s after one Undo it took the pane's copy away in the middle of the
  // next one, and the split closed and opened again (live 2026-12-22, Q210).
  let over = false;
  const done = () => {
    if (over) return;
    over = true;
    clearTimeout(giveUp);
    if (returning === close) returning = null;
    unfreezePane();
    releaseReaderHold();
  };
  const close = () => {
    done();
    reopen = false;
  };
  returning = reopen ? close : null;
  const where = () => {
    const rows = readVisibleRows();
    return { to: rows.findIndex((r) => r.id && aim.has(r.id)), had: rows.findIndex((r) => r.el.classList.contains('btb')) };
  };
  let sent = false;
  let unticked = false;
  // Gmail's cursor moves under the snapshot, before its list shows.
  gateSwap(() => {
    const { to, had } = where();
    // j with an email in the pane opens each one on the way: only with the pane empty.
    if (to < 0 || shownEmailPane()) return true;
    if (cursorJumping) return false;
    if (had === to) {
      // Gmail put it back ticked itself, and keeps it selected in the list it
      // searched (live 2026-12-20, Q92): untick under the snapshot. Only when
      // every tick is on a conversation back from Undo (they were the ticked ones).
      const ticked = readVisibleRows().filter((r) => isTicked(r.el));
      if (!ticked.length) return true;
      if (unticked) return false; // until Gmail's * n is in (the gate gives up in the end)
      if (!ticked.every((r) => r.id && want.has(r.id))) return true;
      unticked = true;
      sendPageKey('*', 'Digit8', 56, true, 'body');
      sendPageKey('n', 'KeyN', 78, false, 'body');
      dbg('undo: untick the conversation back', ticked.length);
      return false;
    }
    if (!sent) {
      sent = true;
      const rows = readVisibleRows().map((r) => r.el);
      hideUnder([rows[to], rows[had]]);
      // After a frame: Gmail has just put its list in (~0.2s), and with the
      // tick in the same frame the page stood still for ~0.5s (live 2026-12-22, Q238).
      requestAnimationFrame(() =>
        setTimeout(() => {
          const now = where();
          if (!snapshotUp() || now.to < 0 || now.had === now.to || shownEmailPane()) return;
          cursorTo(readVisibleRows().map((r) => r.el), now.to, true);
          dbg('undo: cursor to the conversation back', now.had, now.to);
        }),
      );
    }
    return false;
    // Long enough for a j per row to the last row of a long bundle (Q120): the copy stays till the cursor is there.
  }, 2500);
  const off = onSwap(() => {
    off();
    void (async () => {
      // Gmail takes its j's a few at a time: one per row to the last of a
      // long bundle (53, live 2026-12-21, Q120) were still on their way when
      // the copy went. The email didn't open again and the cursor stood out
      // of sight. They are waited for.
      let at = where();
      const until = Date.now() + 3000;
      while (sent && at.to >= 0 && at.had !== at.to && !shownEmailPane() && !outSinceUndo() && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 30));
        at = where();
      }
      const { to, had } = at;
      if (had === to) cursorInSight();
      // It, or one after it (e, z, ↓, e), archived on the copy: reading goes on with the next one, as after any e.
      const again = had >= 0 && had !== to && outSinceUndo();
      if (!reopen || (!again && (to < 0 || had !== to)) || shownEmailPane()) {
        if (reopen) dbg('undo: the email does not open again', to, had);
        return done();
      }
      // It was archived from the right split while being read: it opens there again.
      // Asked for, not one Gmail opens by itself: far down a list its cursor went
      // there with a tick, and the email was closed again (QA 2026-12-22, Q226).
      notePick(readVisibleRows()[had]?.el);
      sendPageKey('o', 'KeyO', 79, false, 'body');
      dbg(stay ? 'undo: the email being read opens again' : 'undo: the email archived while reading opens again', again ? '(the next: one was archived on the copy)' : '');
      const end = Date.now() + 2500;
      while (Date.now() < end && !emailOpen()) await new Promise((r) => setTimeout(r, 30));
      cursorInSight();
      // The copy goes in the frame after the email is in, never before.
      requestAnimationFrame(done);
    })();
  });
  const giveUp = setTimeout(() => {
    off();
    if (reopen) done();
  }, 9000);
}

/** The cursor row inside the part of the list in sight (Gmail's j's under a copy left it below, Q120). */
function cursorInSight() {
  const row = readVisibleRows().find((r) => r.el.classList.contains('btb'))?.el;
  const sc = listScroller();
  if (!row || !sc?.contains(row)) return;
  const r = row.getBoundingClientRect();
  const bottom = Math.min(sc.getBoundingClientRect().bottom, innerHeight);
  const top = listViewTop(sc);
  if (bottom - top < r.height) return;
  const by = r.bottom > bottom ? r.bottom - bottom : r.top < top ? r.top - top : 0;
  if (Math.abs(by) < 1) return;
  const from = sc.scrollTop;
  sc.scrollTop = from + by;
  dbg('undo: cursor row brought in sight', Math.round(sc.scrollTop - from));
}

/** Whether our inbox snapshot puts this conversation in this bundle. */
function inBundle(r: { labels: string[] }, key: string): boolean {
  const s = settings.peek();
  if (key === NO_LABEL_KEY) return !r.labels.some((l) => !s.hidden.includes(l));
  return r.labels.some((l) => 'label:' + l === key || (s.nested === 'parent' && key.startsWith('label:') && l.startsWith(key.slice(6) + '/')));
}

/*
 * Gmail's Undo was done. A bundle list doesn't show the conversations it put
 * back (Gmail never searches again), so search again now, under a snapshot
 * that shows them coming back. It waited for the next read of the list
 * (~1s) and showed nothing meanwhile (QA 2026-12-17, D5).
 */
/*
 * No split: an Undo while the email is open (l took the bundle's label off,
 * z). Back on the list, Gmail showed its list from before the Undo, without
 * the email, and it was counted as archived: the bundle lost it until a
 * Refresh (QA Q83, live 2026-12-19).
 */
let backAfterClose: { key: string; ids: string[]; at: number } | null = null;
function bringBackAfterClose(rows: { id: string | null }[], key: string) {
  const b = backAfterClose;
  if (!b) return;
  backAfterClose = null;
  if (b.key !== key || Date.now() - b.at > 30000) return;
  const shown = new Set(rows.map((r) => r.id));
  const missing = b.ids.filter((id) => !shown.has(id));
  if (!missing.length) return;
  for (const id of missing) seenInView.delete(id);
  dbg('undo: back on the list after the email closed', missing.length);
  bringBackAfterUndo(missing);
}

/** stale: rows still in Gmail's list from before the Undo, that Gmail takes away after it (searched for all the same). */
export function bringBackAfterUndo(ids: string[], stale: string[] = []) {
  pendingDrop = null;
  undoneSeq = inputSeq;
  const key = activeKey.peek();
  // Reading in the right split (QA 2026-12-17, E1): the list beside the email kept 15 of 16 until the email closed.
  // Closed since the z (backEarly is 'list' then): Gmail can take a moment over that, and it opened again (Q271).
  const reading = backEarly ? backEarly === 'reading' : emailOpen();
  if (reading && !splitPane()) {
    // Gmail's list behind it is from before the Undo: bring them back once it shows again.
    if (key && ids.length) backAfterClose = { key, ids, at: Date.now() };
    return dbg('undo: an email is open over the list');
  }
  if (!ids.length || !key || key === HOME_KEY || allKey.peek() || isInboxView()) return dbg('undo: not a bundle list', ids.length, key);
  const visible = readVisibleRows();
  const shown = new Set(visible.map((r) => r.id));
  // Gmail put it back in its own list already (at times it does, live 12-17; its motion: backInWhenGmailAdds).
  // Put back by Gmail itself, the list beside no email: live 2026-12-19 it came
  // back ticked, and then Gmail either took it out again ~0.5s on (back only
  // when its list refreshed ~2s later) or left it ticked with its cursor on the
  // row below. Searched for all the same, as one Gmail didn't put back: the
  // copy shows it at once, and Gmail's fresh list has it unticked, the cursor on it.
  if (!reading) for (const r of visible) if (r.id && ids.includes(r.id) && !stale.includes(r.id)) stale = [...stale, r.id];
  const inList = visible.filter((r) => r.id && ids.includes(r.id) && !stale.includes(r.id));
  if (reading && inList.length === 1) {
    // Reading: it opens again. Gmail's j / k with an email open show the next / previous one; only a step of one.
    const to = visible.indexOf(inList[0]!);
    const had = visible.findIndex((r) => r.el.classList.contains('btb'));
    if (had >= 0 && Math.abs(to - had) === 1) {
      if (to < had) sendPageKey('k', 'KeyK', 75, false, 'body');
      else sendPageKey('j', 'KeyJ', 74, false, 'body');
      dbg('undo: Gmail put it back itself; it opens again');
    }
  }
  const mine = inboxRows
    .peek()
    .filter((r) => r.id && ids.includes(r.id) && (!shown.has(r.id) || stale.includes(r.id)))
    .filter((r) => inBundle(r, key));
  dbg('undo: bring back', ids.length, 'shown already', inList.length, 'to search for', mine.length, reading ? '(reading)' : '');
  if (mine.length) researchOnce(key, mine.map((r) => r.id!), reading);
}
/*
 * z before Gmail offers its Undo (0.8-1.8s after e): nothing moved until
 * then. The rows come back at once on a copy of the list, which stays for
 * Gmail's Undo and the search after it (2026-12-22, Q191). Returns what to
 * call once Gmail undid it, or didn't; null when the list can't be copied.
 * Reading in the right split the same, and the email is back in the pane.
 * Between two emails, the pane empty, the copy was the full-width list's and
 * lay over the pane (live 2026-12-22, Q209).
 */
let backEarly: false | 'list' | 'reading' = false;
let earlyStay: string | null = null;
export function showBackEarly(): { ids: string[]; done: (undone: boolean) => void } | null {
  const key = activeKey.peek();
  // e on a bundle's last email clears it: z showed an empty list, nothing lit, until Gmail had undone it (~1s, QA 2026-12-23, Q331).
  const cleared = clearingNow.of;
  const back = undoRows() ?? (cleared && cleared.bundle.key === key ? { ids: cleared.ids, list: cleared.ids } : null);
  if (!back || !key || key === HOME_KEY || allKey.peek() || isInboxView() || snapshotUp()) return null;
  const reading = !!splitPane() && (emailOpen() || back.ids.some(justLeftPane));
  if (emailOpen() && !reading) return null;
  const here = new Set(visibleRows().filter((r) => !isOut(r)).map(rowId));
  const list = back.list.filter((id) => here.has(id) || back.ids.includes(id));
  const stay = (earlyStay = reading ? staysOpen(back.ids) : null);
  nextSnapshotBringsBack(key, back.ids, stay);
  nextSnapshotScrolled(key);
  if (reading) snapshotHereOnce();
  if (!showSnapshot(key, listHash(), { ids: list })) return null;
  holdUntilSearched(key);
  if (cleared) {
    // Its rows are still on their way out for the clear: the copy's would go with them.
    riseSnapshot();
    backSoon.value = cleared;
  }
  if (reading) holdPane(back.ids);
  backEarly = reading ? 'reading' : 'list';
  let closed = false;
  if (reading) {
    returning = () => {
      closed = true;
      if (backEarly) backEarly = 'list';
      unfreezePane();
      releaseReaderHold();
    };
  }
  dbg('undo: back on a copy, Gmail’s Undo to come', back.ids.length);
  return {
    ids: back.ids,
    done: (undone) => {
      backEarly = false;
      if (cleared) backSoon.value = null;
      // Not searched for again: nothing to wait for under the copy.
      if (undone && !holdUntilSearched(null)) return;
      dropSnapshot(true);
      if (!reading || closed) return;
      // Gmail put it back in its list itself: it opens in a moment.
      const end = Date.now() + (undone ? 1500 : 0);
      const settle = () => {
        if (Date.now() < end && openThreadId() !== stay && !back.ids.includes(openThreadId() ?? '')) return void setTimeout(settle, 30);
        unfreezePane();
        releaseReaderHold();
      };
      settle();
    },
  };
}

let lastBundle: string | null = null;

/**
 * We archived a whole bundle and left before Gmail emptied the list, so
 * the list never showed them going. Drop them here (Undo still restores).
 */
export function markArchived(key: string, ids: string[]) {
  dropIds(ids, key);
  liveCounts.value = { ...liveCounts.peek(), [key]: { total: 0, unread: 0 } };
}

/** Conversations that left the inbox: drop them, and let Undo bring them back. */
function dropIds(ids: string[], key: string | null = null) {
  const goneSet = new Set(ids);
  for (const id of ids) seenInView.delete(id);
  const rows = inboxRows.peek();
  // Gmail may already have emptied the list and dropGone recorded them: keep those too.
  const earlier = lastDropped && Date.now() - lastDropped.at < 5000 ? lastDropped.rows.filter((r) => r.id && goneSet.has(r.id)) : [];
  const now = rows.filter((r) => r.id && goneSet.has(r.id) && !earlier.some((x) => x.id === r.id));
  if (!earlier.length && !now.length) return;
  lastDropped = { rows: [...earlier, ...now], at: Date.now() };
  noteDroppedPlaces(rows, goneSet);
  lastBundle = key;
  // Counts read inside a bundle win over the inbox snapshot: take these off them too.
  const lc = { ...liveCounts.peek() };
  let lcChanged = false;
  for (const r of now) {
    const keys = r.labels.length ? r.labels.map((l) => 'label:' + l) : [NO_LABEL_KEY];
    for (const k of keys) {
      const c = lc[k];
      if (!c || k === key) continue;
      lc[k] = { total: Math.max(0, c.total - 1), unread: Math.max(0, c.unread - (r.unread ? 1 : 0)) };
      lcChanged = true;
    }
  }
  if (lcChanged) liveCounts.value = lc;
  moveTotal(-now.length);
  inboxRows.value = rows.filter((r) => !r.id || !goneSet.has(r.id));
  dbg('left the inbox', key ?? 'open email', ids.length);
}

/**
 * The label picker put a label on these conversations or took it off: the
 * panel follows at once (Jay 2026-12-15: after a change the counts stayed
 * as they were until the bundle was visited again).
 */
/*
 * A label the picker just added or took off, until Gmail's row shows it too.
 * Gmail redraws the row's chips a moment after its menu closes; a read of the
 * list in between (the picker's untick wakes one, PR 90) would put the old
 * labels back and the panel count with them.
 */
const LABEL_CHANGE_MS = 5000;
// Conversations the picker just put a label on (no label fill for them in No label).
const PICKED_MS = 10000;
const pickedAt = new Map<string, number>();
// When the user last changed a label on a conversation, or undid that.
const labelledAt = new Map<string, number>();
export const labelsChangedSince = (id: string, t: number) => (labelledAt.get(id) ?? 0) >= t;
const labelChanges = new Map<string, { label: string; on: boolean; at: number }[]>();
function withLabelChanges<T extends { id?: string | null; labels: string[] }>(r: T): T {
  const list = r.id ? labelChanges.get(r.id) : undefined;
  if (!list) return r;
  const now = Date.now();
  const live = list.filter((c) => now - c.at < LABEL_CHANGE_MS && r.labels.includes(c.label) !== c.on);
  if (live.length) labelChanges.set(r.id!, live);
  else labelChanges.delete(r.id!);
  if (!live.length) return r;
  let labels = r.labels;
  for (const c of live) labels = c.on ? [...labels, c.label] : labels.filter((l) => l !== c.label);
  return { ...r, labels };
}

/*
 * Gmail's own Label as menu (the open email's or the list toolbar's Labels
 * button), then Apply: the labels as its checkboxes say now. Not noted, a
 * conversation whose bundle label came off counted as archived when it left
 * the list: the inbox total went down and No label never got it (live
 * 2026-12-19, Q66). Only labels that change, so an Undo reverses the right one.
 */
export function noteLabelMenu(ids: string[], states: [string, boolean][]) {
  const rows = inboxRows.peek().filter((r) => r.id && ids.includes(r.id));
  /*
   * Only the user's own labels, as rows carry them. The menu also lists
   * Gmail's categories (Promotions, Social...) as boxes: taken as a label,
   * Promotions turned up as a bundle of its own (live 2026-12-19).
   */
  const known = new Set([...inboxRows.peek().flatMap((r) => r.labels), ...bundles.peek().flatMap((b) => (b.label ? [b.label] : []))]);
  for (const [name, on] of states) {
    if (!known.has(name) || CATEGORY_NAMES.has(name.toLowerCase())) continue;
    if (rows.some((r) => r.labels.includes(name) !== on)) noteLabelChange(ids, name, on);
  }
}
const CATEGORY_NAMES = new Set<string>([...CATEGORY_TABS, 'primary']);

export function noteLabelChange(ids: string[], label: string, on: boolean) {
  const set = new Set(ids.filter(Boolean));
  if (!set.size) return;
  for (const id of set) labelledAt.set(id, Date.now());
  /*
   * Gmail's categories (Social, Promotions...) stand in the picker beside the
   * labels but aren't the user's: picking Social made a bundle "Social" (Q160).
   * Only kept as the last change, so its Undo isn't taken for an archive's.
   */
  if (CATEGORY_NAMES.has(label.toLowerCase())) {
    lastLabelChange = { ids: [...set], label, on, at: Date.now() };
    return;
  }
  if (on) for (const id of set) pickedAt.set(id, Date.now());
  relabelCopies([...set], label, on);
  for (const id of set) labelChanges.set(id, [...(labelChanges.get(id) ?? []).filter((c) => c.label !== label), { label, on, at: Date.now() }]);
  lastLabelChange = { ids: [...set], label, on, at: Date.now() };
  let changed = false;
  const rows = inboxRows.peek().map((r) => {
    if (!r.id || !set.has(r.id) || r.labels.includes(label) === on) return r;
    changed = true;
    const labelColors = { ...r.labelColors };
    if (on) labelColors[label] ??= '';
    else delete labelColors[label];
    return { ...r, labels: on ? [...r.labels, label] : r.labels.filter((l) => l !== label), labelColors };
  });
  if (!changed) return;
  // Counts read inside a bundle are out of date for these two: count them from the inbox again.
  const lc = { ...liveCounts.peek() };
  delete lc['label:' + label];
  delete lc[NO_LABEL_KEY];
  batch(() => {
    liveCounts.value = lc;
    inboxRows.value = rows;
  });
  dbg('label picker:', on ? 'added' : 'took off', label, set.size);
}

/*
 * Gmail's Undo (z, or the toast's Undo link) puts archived conversations
 * back. Put them back in our inbox snapshot too, so their bundles return.
 */
// The picker's last label change: Gmail's Undo (its toast) takes it back.
let lastLabelChange: { ids: string[]; label: string; on: boolean; at: number; over?: boolean } | null = null;
function labelChangedJustNow(id: string) {
  const c = lastLabelChange;
  return !!c && Date.now() - c.at < 3000 && c.ids.includes(id);
}
/**
 * The picker just took this bundle's own label off this row, and Gmail still
 * draws it while it fades out. Counted with the rest, the panel went
 * 65 → 64 → 65 → 64 in 0.3s (live 2026-12-22, Q159).
 */
function labelJustOff(id: string | null | undefined, key: string) {
  const c = lastLabelChange;
  return !!c && !!id && !c.on && key === 'label:' + c.label && Date.now() - c.at < LABEL_CHANGE_MS && c.ids.includes(id);
}
/*
 * An archive, delete or snooze after a label change: Gmail's Undo is that
 * one's now. Known only once the list was read without the mail, a z (or a
 * mail that was the bundle's last one) before that was taken for the label's:
 * the panel put the label back for us alone (live 2026-12-22, Q179).
 */
let listAction: { at: number; toast: string } | null = null;
export const noteListActionAt = () => {
  listAction = { at: Date.now(), toast: undoToast() };
  noteUndoAsked();
};
/** An Undo of the toast `offered`: not the last label change's, when an action since then brought a toast of its own. */
export function settleUndo(offered: string) {
  if (lastLabelChange && listAction && listAction.at >= lastLabelChange.at && offered !== listAction.toast) lastLabelChange.over = true;
}
function labelUndoable() {
  const c = lastLabelChange;
  if (!c || c.over || Date.now() - c.at > 30000) return null;
  // Rows seen gone since then: an Undo is about them, unless the label is what Gmail was asked for last.
  // e, l, z: Gmail kept the archived row till its Undo drew the list again, and that read as an e after
  // the label. The email came back in Gmail, not in our bundle, the cursor elsewhere (2026-12-22, Q258).
  if (lastDropped && lastDropped.at > c.at && !c.ids.every(undoIsAbout)) return null;
  return c;
}
/** The conversations an Undo of the last label change would bring back into their bundle. */
export function labelUndoIds(): string[] {
  const c = labelUndoable();
  return c && !c.on ? c.ids : [];
}
/**
 * Gmail undid the picker's last label change (newer than any archive): undo
 * it in our snapshot too. The ids to bring back into the list, or null when
 * the Undo was not about a label.
 */
export function undoLabelChange(): string[] | null {
  const c = labelUndoable();
  if (!c) return null;
  // Counted as gone meanwhile (its row was still on its way out in the next bundle): back in the inbox first.
  if (lastDropped?.rows.some((r) => r.id && c.ids.includes(r.id))) restoreDropped();
  noteLabelChange(c.ids, c.label, !c.on);
  lastLabelChange = null;
  pendingDrop = null;
  // Each Undo searches again once (researchOnce). Without the time of this
  // one, a second Undo on the same conversation counted as already searched:
  // the row came back late, the cursor left on the row below (live 2026-12-19).
  if (!c.on) for (const id of c.ids) undoneAt.set(id, Date.now());
  return c.on ? [] : c.ids;
}

/** The conversations an Undo now would bring back (without bringing them back). */
export function droppedIds(): string[] {
  if (!lastDropped || Date.now() - lastDropped.at > 30000) return [];
  return lastDropped.rows.map((r) => r.id!).filter(Boolean);
}

/** One of them, as it was. z shows it again before Gmail's Undo brings it back for real. */
export const droppedRow = (id: string): RowData | undefined => lastDropped?.rows.find((r) => r.id === id);

export function restoreDropped(): string[] {
  if (!lastDropped || Date.now() - lastDropped.at > 30000) return [];
  const have = new Set(inboxRows.peek().map((r) => r.id));
  // Gmail can draw two quick e's in one go: the Undo is about the second (Q202).
  // Nor about one archived long before that Gmail kept in its list till now (Q258).
  const asked = !!undoRows();
  const undone = lastDropped.rows.filter((r) => !r.id || (asked ? undoIsAbout(r.id) : !leftBefore(r.id)));
  const back = undone.filter((r) => !have.has(r.id));
  for (const r of undone) if (r.id) undoneAt.set(r.id, Date.now());
  const all = undone.map((r) => r.id!).filter(Boolean);
  lastDropped = null;
  if (!back.length) return all;
  dbg('undo: back in the inbox', back.length);
  const next = [...inboxRows.peek()];
  for (const r of [...back].sort((a, b) => (droppedAt.get(a.id!) ?? 1e9) - (droppedAt.get(b.id!) ?? 1e9))) {
    next.splice(Math.min(droppedAt.get(r.id!) ?? next.length, next.length), 0, r);
  }
  moveTotal(back.length);
  inboxRows.value = next;
  // The bundle we left shows its mail again.
  const lc = { ...liveCounts.peek() };
  for (const r of back) {
    for (const l of r.labels) delete lc['label:' + l];
    if (!r.labels.length) delete lc[NO_LABEL_KEY];
  }
  if (lastBundle) delete lc[lastBundle];
  liveCounts.value = lc;
  return all;
}

/** Read in the right split: our records of the inbox follow the rows beside the email, which are taken in only once it closes (Q300). */
function noteRead() {
  const now = new Map(readVisibleRows().map((r) => [r.id, r.unread]));
  let changed = false;
  const next = inboxRows.peek().map((r) => {
    const unread = r.id ? now.get(r.id) : undefined;
    if (unread === undefined || unread === r.unread) return r;
    changed = true;
    return { ...r, unread };
  });
  if (changed) inboxRows.value = next;
}

/*
 * Every row in an in:inbox search is inbox mail. Add any we don't know
 * (new mail, or mail back from Undo) so its bundle shows without a trip to
 * the inbox.
 */
function upsertInbox() {
  const fresh = new Map(readVisibleRows().map(strip).filter((r) => r.id).map((r) => [r.id, withLabelChanges(r)]));
  /*
   * Just archived here, but Gmail's list still draws it for a moment (an
   * email archived while open, no split): it isn't back. Taken in again, it
   * left a second time when the list caught up, and the panel's inbox total
   * went down by two (live 2026-12-19, Q65). Undo brings it back itself.
   */
  for (const id of droppedIds()) fresh.delete(id);
  const rows = inboxRows.peek();
  let changed = false;
  // Known ones: take their labels as they are now (a label added since the inbox was read).
  const next = rows.map((r) => {
    const f = r.id ? fresh.get(r.id) : undefined;
    if (!f) return r;
    fresh.delete(r.id!);
    if (JSON.stringify(f.labels) === JSON.stringify(r.labels) && f.unread === r.unread) return r;
    changed = true;
    return f;
  });
  if (fresh.size) changed = true;
  if (changed) inboxRows.value = [...next, ...fresh.values()];
}

/*
 * Inbox pages. Gmail shows one page (50 or 100) at a time; each page the
 * user opens adds its rows, and none replaces another (page 2 used to
 * replace page 1). When page 1 holds the whole inbox, the rest is dropped.
 */
const pageIds = new Map<string, string[]>();
/** The inbox's search pages: every category at once, whatever the inbox type. */
const SEARCH_TAB = '*';
const pageKey = (tab: string, p: number) => `${tab === SEARCH_TAB ? 9 : CATEGORY_TABS.indexOf(tab as never) + 1}|${String(p).padStart(4, '0')}`;

/*
 * A Refresh that reads every page of the inbox knows all of it: a
 * conversation on none of them is no longer in the inbox. Kept, it stayed
 * counted for good (live 2026-12-20: mail read from category pages that
 * were not inbox tabs stayed in the bundles after the next full Refresh).
 */
let readIds: Set<string> | null = null;
let readShort = false;
export function inboxReadStart(): void {
  readIds = new Set();
  readShort = false;
  // The page on screen may not be read again (nothing changes on it): its rows count as read.
  if ((isInboxView() || isInboxSearch()) && !inboxSectioned()) for (const r of readVisibleRows()) if (r.id) readIds.add(r.id);
}
/** The pages were all read (`complete`): the inbox is what they held. */
export function inboxReadEnd(complete: boolean): void {
  const ids = readIds;
  readIds = null;
  if (!ids) return;
  // A page that held fewer rows than its pager said may have been read before Gmail drew it all.
  if (!complete || readShort || !ids.size) return dbg('scan: inbox not pruned', complete, readShort, ids.size);
  const rows = inboxRows.peek();
  const keep = rows.filter((r) => !r.id || ids.has(r.id));
  for (const [n, list] of pageIds) pageIds.set(n, list.filter((id) => ids.has(id)));
  // Every page read: the panel counts the inbox itself (Gmail's "of N" is an estimate).
  const t = inboxTotal.peek();
  if (t && t.total !== keep.length) inboxTotal.value = { ...t, total: keep.length };
  if (keep.length === rows.length) return;
  dbg('scan: on no inbox page, dropped', rows.length - keep.length);
  inboxRows.value = keep;
}

function pageNumber(): number {
  const m = listHash().match(/\/p(\d+)$/);
  return m ? Number(m[1]) : 1;
}

/*
 * Gmail's sidebar Inbox link carries its unread count in aria-label
 * ("Inbox 22 unread", verified 2026-12-07; 0 shows as plain "Inbox").
 * In any language, the count is also the .bsU beside the link (none at 0,
 * verified 2026-12-12).
 */
function readInboxUnread(): number | null {
  const link = navLink('Inbox');
  if (link) {
    const n = link.closest('.TO')?.querySelector('.bsU')?.textContent?.replace(/[^\d]/g, '') ?? '';
    return n ? Number(n) : 0;
  }
  const a = [...document.querySelectorAll('[aria-label^="Inbox"]')].map((e) => e.getAttribute('aria-label')!).find((l) => /^Inbox( \d|$)/.test(l.trim()));
  if (!a) return null;
  const m = a.match(/^Inbox\s+([\d,]+)\s+unread/i);
  if (m) return Number(m[1]!.replace(/,/g, ''));
  return /^Inbox$/i.test(a.trim()) ? 0 : null;
}

/** Gmail's pager, "1–50 of 234" (or "of many"). */
function readPager(): { first: number; last: number; total: number | null } | null {
  // Never our copy of Gmail's toolbar. And textContent, not innerText: while
  // a snapshot is up (a switch, or the list frozen during Refresh) Gmail's
  // toolbar is visibility:hidden, and innerText skips hidden text. The pager
  // read as empty, so Refresh kept an old total and either missed new pages
  // or waited 8s on a page that doesn't exist (checked live 2026-12-12).
  const el = [...document.querySelectorAll<HTMLElement>('div[role="main"] .Dj, [gh="tm"] .Dj')].find(
    (e) => e.offsetParent !== null && !e.closest('#gb-snap, #gb-snap-tb'),
  );
  const nums = el?.textContent?.match(/\d[\d,.]*/g)?.map((x) => Number(x.replace(/[,.]/g, '')));
  if (!nums || nums.length < 2) return null;
  return { first: nums[0]!, last: nums[1]!, total: nums[2] ?? null };
}

/**
 * The inbox's last page has been read, so the panel knows every inbox
 * conversation and counts them itself. Gmail's "of N" is an estimate that
 * comes and goes: live 2026-12-18 it said "1–100 of 187" while its last page
 * was "101–140 of 187", and a few minutes later "1–100 of 137" with "101–140
 * of 140". Taken as the total, the panel kept saying "Counting 140 of 187 …
 * Refresh to count all." right after a Refresh had read every page.
 */
let allPagesRead = false;

function mergePage(rows: RowData[]): RowData[] {
  const p = pageNumber();
  const search = isInboxSearch();
  const tab = search ? SEARCH_TAB : inboxTab() ?? '';
  const pager = tab === '' || search ? readPager() : null;
  if (readIds) {
    for (const r of rows) if (r.id) readIds.add(r.id);
    if (pager && rows.length !== pager.last - pager.first + 1) readShort = true;
  }
  if (pager) {
    const pageSize = p === 1 ? Math.max(rows.length, pager.last - pager.first + 1) : inboxTotal.peek()?.pageSize ?? 50;
    // A later page that isn't full is the inbox's last.
    if (p > 1 && pager.last - pager.first + 1 < pageSize) allPagesRead = true;
    const t = {
      total: pager.total,
      pageSize: p === 1 && pager.total !== null && pager.total <= rows.length ? Math.max(pageSize, 50) : pageSize,
    };
    if (JSON.stringify(t) !== JSON.stringify(inboxTotal.peek())) inboxTotal.value = t;
  }
  const ids = rows.map((r) => r.id).filter((x): x is string => !!x);
  const here = new Set(ids);
  const k = pageKey(tab, p);
  // Read before on this page, above a conversation still on it, and on no
  // other page now: it left the inbox (archived on the phone or in another
  // tab). One below every row still here may only have slid to the next page.
  const before = pageIds.get(k) ?? [];
  let lastStill = -1;
  before.forEach((id, i) => {
    if (here.has(id)) lastStill = i;
  });
  const left = new Set(
    before.slice(0, lastStill).filter((id) => !here.has(id) && ![...pageIds].some(([n, list]) => n !== k && list.includes(id))),
  );
  if (left.size) dbg('left the inbox elsewhere', left.size);
  const whole = p === 1 && (pager ? pager.total !== null && pager.total <= rows.length : rows.length < 50);
  // One page holds this whole tab: its other pages go (other tabs stay). The search's holds every tab.
  if (whole) for (const n of [...pageIds.keys()]) if (search || n.startsWith(k.split('|')[0] + '|')) pageIds.delete(n);
  // Pages are read at different times: a conversation belongs to the page it was last seen on.
  for (const [n, list] of pageIds) if (n !== k) pageIds.set(n, list.filter((id) => !here.has(id)));
  pageIds.set(k, ids);
  // With category tabs a tab is only part of the inbox: never all of it.
  if (whole && pageIds.size === 1 && (search || !inboxHasTabs())) return rows;
  const known = new Map(inboxRows.peek().map((r) => [r.id, r]));
  for (const r of rows) known.set(r.id, r);
  const out: RowData[] = [];
  const used = new Set<string>();
  for (const n of [...pageIds.keys()].sort()) {
    for (const id of pageIds.get(n)!) {
      const r = known.get(id);
      if (r && !used.has(id)) {
        out.push(r);
        used.add(id);
      }
    }
  }
  // Found by bundle searches, on no page read yet.
  for (const r of inboxRows.peek()) if (r.id && !used.has(r.id) && !left.has(r.id)) out.push(r);
  const t = inboxTotal.peek();
  if (allPagesRead && (tab === '' || search) && t && t.total !== out.length) inboxTotal.value = { ...t, total: out.length };
  return out;
}

/*
 * "No label" is complete on screen: an inbox row we counted there that is
 * missing has left the inbox (deleted on the phone, say). Drop it now
 * instead of waiting for the next inbox visit.
 */
function catchUpNoLabel() {
  const rows = readVisibleRows();
  if (rows.length >= 50) return;
  const here = new Set(rows.map((r) => r.id));
  const hidden = settings.peek().hidden;
  const keep = inboxRows.peek().filter((r) => !r.id || here.has(r.id) || r.labels.some((l) => !hidden.includes(l)));
  if (keep.length !== inboxRows.peek().length) {
    dbg('no label: caught up', inboxRows.peek().length - keep.length);
    inboxRows.value = keep;
  }
}

/*
 * Label changes, for the corrections log. Only where Gmail shows every
 * label chip: the inbox and searches (bundles are searches). A label's own
 * page (#label/X) leaves out X's chip, so it is skipped.
 */
function watchLabelChips() {
  const l = listHash();
  const h = document.querySelector<HTMLElement>('h2.hP[data-thread-perm-id]');
  const openId = h ? '#' + h.getAttribute('data-thread-perm-id') : null;
  if (isInboxView() || l.startsWith('#search/')) {
    for (const r of readVisibleRows()) {
      if (!r.id) continue;
      const fromEl = r.el.querySelector('[email]');
      sawLabels({
        id: r.id,
        labels: r.labels,
        subject: r.subject,
        from: fromEl ? `${fromEl.getAttribute('name') ?? ''} <${fromEl.getAttribute('email')}>`.trim() : r.senders.join(', '),
        legacyId: r.el.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ?? null,
      }, 'row', r.id === openId);
    }
  }
  if (h && openId) {
    const chips = [...(h.parentElement?.querySelectorAll('.hN[data-name]') ?? [])].map((c) => c.getAttribute('data-name')!).filter((n) => n && !SYSTEM_CHIPS.has(n));
    const root = readerRoot();
    const fromEl = root?.querySelector('.gD[email]');
    sawLabels({
      id: openId,
      labels: chips,
      subject: h.textContent?.trim() ?? '',
      from: fromEl ? `${fromEl.getAttribute('name') ?? ''} <${fromEl.getAttribute('email')}>`.trim() : '',
      legacyId: h.getAttribute('data-legacy-thread-id'),
    }, 'open');
  }
}

/*
 * Archive or delete from an open email. Gmail shows its Undo toast and
 * moves on (back to the list, or the next email). The list never showed
 * the row leaving, so drop the conversation here. A label or star change
 * also has Undo, but the same email stays open, so it is left alone.
 */
let shownOpen: string | null = null;
let toastShown = '';
let pendingDrop: { id: string; at: number; seq: number } | null = null;
/*
 * The user's own keys and clicks, counted. An archive moves the pane on by
 * Gmail's hand, with nothing pressed after its toast. A toast that only
 * changed the email (our mark as read, Gmail's "Conversation marked as read ·
 * Undo") is followed by the user's ↓ or z: taken for an archive, ↓ within
 * 2.5s dropped every email read on the way, and the bundle's copy after z
 * left out the email open beside the list (live 2026-12-21, Q143).
 */
let inputSeq = 0;
/*
 * After an Undo the search for what came back swaps the pane, with nothing
 * pressed. e's toast came up to 1.8s late, with the next email in the pane
 * already: that one was then counted as archived, and the bundle came back
 * without it, one short, for the next visits (live 2026-12-22, Q208).
 */
let undoneSeq = -1;
const onUserInput = (e: Event) => {
  if (!e.isTrusted) return;
  if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  /*
   * Gmail's toast is outside what we watch: read only with the next change on
   * the page, often this very key's or click's. e, then ↓ or a click ~1s
   * later: the toast looked new after it, and the email just read counted as
   * archived, the bundle one short (2026-12-22, Q216). Here already: not its doing.
   */
  if (document.getElementById('link_undo')) toastShown = undoToast();
  inputSeq++;
};

function openThreadId(): string | null {
  const id = document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id');
  return id ? '#' + id : null;
}

/** The text of Gmail's toast while it offers Undo; '' when there is none. */
export function undoToast(): string {
  const l = document.getElementById('link_undo');
  if (!l || l.offsetParent === null) return '';
  return (l.closest('[role="alert"]') ?? l.parentElement)?.textContent ?? 'undo';
}

/** The open email's "Inbox" label chip (div.hN[data-name=Inbox], verified 2026-12-07). */
function openHasInboxChip(): boolean | null {
  const h = document.querySelector('h2.hP[data-thread-perm-id]');
  if (!h) return null;
  return [...(h.parentElement?.querySelectorAll('.hN[data-name]') ?? [])].some((c) => isInboxName(c.getAttribute('data-name')!));
}
let chipOf: { id: string; inbox: boolean } | null = null;

function trackOpenEmail() {
  const now = openThreadId();
  // Archived while it stays on screen (a search result): its Inbox chip goes.
  const chip = openHasInboxChip();
  if (now && chip !== null) {
    if (chipOf?.id === now && chipOf.inbox && !chip) {
      dropIds([now]);
      pendingDrop = null;
    } else if (chipOf?.id === now && !chipOf.inbox && chip && lastDropped?.rows.some((r) => r.id === now)) {
      restoreDropped(); // back in the inbox (Undo, or a redraw of the header)
    }
    chipOf = { id: now, inbox: chip };
  } else chipOf = null;
  const toast = undoToast();
  // A new toast (or new text in one still showing) is a new action.
  /*
   * Not a label change on it (the picker taking the bundle's label off): the
   * email stays in the inbox. Taken for an archive, z's search swapping the
   * pane within 2.5s counted it gone, and the bundle lost it for good (QA Q82).
   * Nor "marked as read", ours on opening it: on to another bundle and back, it was
   * missing from its bundle's copy for ~0.6s (live 2026-12-23, 3 of 3, Q301).
   */
  if (toast && toast !== toastShown && shownOpen && inputSeq !== undoneSeq && !askedForOthers(shownOpen) && !labelChangedJustNow(shownOpen) && !toastIsOurMark(2500)) pendingDrop = { id: shownOpen, at: Date.now(), seq: inputSeq };
  toastShown = toast;
  if (pendingDrop && (Date.now() - pendingDrop.at > 2500 || inputSeq !== pendingDrop.seq)) pendingDrop = null;
  if (pendingDrop && now !== pendingDrop.id) {
    dropIds([pendingDrop.id]);
    pendingDrop = null;
  }
  shownOpen = now;
}

/** Forget included conversations that have left the inbox. */
function pruneIncluded(rows: RowData[]) {
  const s = settings.peek();
  if (!s.include) return;
  const inInbox = new Set(rows.map((r) => r.id));
  let changed = false;
  const next: NonNullable<typeof s.include> = {};
  for (const [label, list] of Object.entries(s.include)) {
    const keep = list.filter((t) => inInbox.has(t.id));
    if (keep.length !== list.length) changed = true;
    if (keep.length) next[label] = keep;
  }
  if (changed) settings.value = { ...s, include: next };
}

let onMutation: ((recs?: MutationRecord[]) => void) | null = null;
/**
 * Runs in the observer itself, before the browser paints. Gmail swaps the
 * list's container when it navigates, and the bundle header lived in the
 * old one for a frame (a one-frame blink, 2026-12-08); a rAF was too late.
 */
export function setOnMutation(fn: ((recs?: MutationRecord[]) => void) | null) {
  onMutation = fn;
}

export function watchGmail(onChange?: () => void): () => void {
  let raf = 0;
  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      // Follow Gmail's list to the container it is in now. Gmail draws some
      // views (Home's search after a bundle) in a container outside the one
      // we watched, and checked again only every 2s: changes there went
      // unseen, and when Gmail rewrote Home's rows (it does when its cursor
      // moves) they stayed flat, without their sections (QA 2026-12-13).
      const t0 = performance.now();
      lapStart();
      attach();
      read();
      lap('read');
      onChange?.();
      laps('page read', t0);
      // What runs after it before the frame paints (our measures, the panel's render, Gmail's resize).
      const t1 = performance.now();
      queueMicrotask(() => slow('after page read', t1));
    });
  };
  rescan = schedule;
  setBeforeGo((to, user) => {
    markNav(to);
    // The user picked a bundle (or Home) while an email was open: it is closing on
    // purpose, no other email is coming. Held for the grace, the list and header
    // were gone for ~4 frames before the bundle's snapshot showed (live 12-17, D10).
    if (!user || threadInHash(to)) return;
    if (readerOpen.peek()) noteClose();
    // Right after e or ↓ the last email stood there as a still copy, waiting for the
    // next one: over the new bundle's pane for 1.2s (live 2026-12-22, Q257).
    // (Not for the same list searched again: that is z, with a copy of the email coming back.)
    if (normHash(listHash(to)) === normHash(listHash())) return;
    stopStep(true);
    if (paneFrozen()) unfreezePane();
  });
  setNavHooks({
    // Only a bundle switch waits: not during Refresh (it holds the view itself), not over an open email.
    loading: () => !scanning.peek() && !emailOpen() && (!!pendingKey() || (!heldView.peek() && !!activeKey.peek() && gmailLoading())),
    hold: (key, hash) => {
      holdSnapshot(false);
      if (!showSnapshot(key, listHash(hash))) return false;
      holdSnapshot(true);
      heldView.value = { key, all: null };
      dbg('click waits for Gmail:', key);
      // If Gmail never says it is done, go anyway once the wait runs out.
      setTimeout(() => rescan(), Math.max(0, navAt + LOAD_MS - Date.now()) + 50);
      rescan();
      return true;
    },
    release: (going) => {
      holdSnapshot(false);
      if (heldView.peek()) heldView.value = null;
      /*
       * Passed on and back to the bundle Gmail never left (↓↓↓ ↑↑↑): Gmail
       * draws nothing, so nothing read the page and the last bundle's copy
       * stayed over the list, clicks going to the rows under it (live
       * 2026-12-22, Q172: 13s, until a reload). Gmail's own list is under it:
       * it goes in the same frame as the highlight (the next read took 0.11-0.16s live).
       */
      if (!going && snapshotUp() && !listLoading() && !scanning.peek() && visibleRows().length) dropSnapshot(false);
      rescan();
    },
  });
  let observed: Element | null = null;
  /*
   * Gmail sometimes swaps the whole view, the watched root with it: with an
   * email open in the right split, a click on a bundle took the view (email
   * and list) out and put a new one in a few levels up (live 2026-12-19,
   * Q57). Nothing watched there, the new empty list went unread for a frame,
   * blank, before the bundle's snapshot showed. The root's ancestors are
   * watched too, for children only.
   */
  const up = new MutationObserver(() => {
    bridgeNoView();
    onMutation?.();
    schedule();
  });
  const mo = new MutationObserver((recs) => {
    // Gmail's hover look only: reading the page now makes a row's hover buttons flicker (lib/gmail-dom/hover).
    if (onlyHover(recs)) return;
    syncHomeIfMoved();
    onMutation?.(recs);
    schedule();
  });
  const attach = () => {
    // Gmail's main area, never our snapshot of it (also role=main, at the end of the page).
    const main = gmailMain();
    // Gmail keeps several views; watch their common parent so view switches are seen.
    const root = main ? (main.parentElement?.parentElement ?? main) : null;
    if (root && root !== observed) {
      mo.disconnect();
      up.disconnect();
      observed = root;
      for (let a = root.parentElement, n = 0; a && a !== document.body && n < 6; a = a.parentElement, n++) up.observe(a, { childList: true });
      // aria-checked: a tick, for the re-open guard (watchSelection).
      mo.observe(observed, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'aria-checked'] });
    }
  };
  const onHash = () => {
    if (!threadInHash()) listNavAt = Date.now();
    // Gmail went somewhere (a click in Gmail, Back): a bundle the user was passing over goes.
    // Not when it is our own last go arriving after the user moved on (see ownHashChange).
    if (!ownHashChange()) endPreview();
    markNav();
    attach();
    schedule();
  };
  attach();
  schedule();
  const stopPicks = watchPicks();
  const stopRowSwitch = watchRowSwitch();
  window.addEventListener('hashchange', onHash);
  // Gmail's "View messages" under a search (Trash and Spam): same hash, other results.
  const onWiden = (e: Event) => {
    if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target as Element | null;
    if (!t?.closest?.('div[role="main"] td.TC .ahf')) return;
    noteWidened(listHash());
    dbg('list widened to Trash and Spam', location.hash);
    schedule();
  };
  document.addEventListener('click', onWiden, true);
  document.addEventListener('keydown', onWiden, true);
  window.addEventListener('keydown', onUserInput, true);
  window.addEventListener('mousedown', onUserInput, true);
  const poll = setInterval(attach, 2000);
  return () => {
    setNavHooks(null);
    cancelAnimationFrame(raf);
    raf = 0;
    rescan = () => {};
    mo.disconnect();
    up.disconnect();
    stopPicks();
    stopRowSwitch();
    clearInterval(poll);
    window.removeEventListener('hashchange', onHash);
    document.removeEventListener('click', onWiden, true);
    document.removeEventListener('keydown', onWiden, true);
    window.removeEventListener('keydown', onUserInput, true);
    window.removeEventListener('mousedown', onUserInput, true);
  };
}
