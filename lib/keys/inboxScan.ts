/*
 * Read every inbox page, on request. The panel only sees rows Gmail has on screen, one page of 50
 * or 100. A hidden copy of Gmail can't do this: Gmail takes over the tab's
 * address from a frame, and refuses to run in a sandboxed one. So flip
 * through the pages in this tab behind a note, then go back.
 */
import { cleanHash, goOwn, onUserNav, pendingKey } from '../gmail-dom/nav';
import { visibleRows } from '../gmail-dom/selectors';
import { INBOX_SEARCH, inboxHasTabs, inboxReadEnd, inboxReadStart, inboxSectioned, inboxTab, isInboxSearch, isInboxView, listHash, listLoading } from '../gmail-dom/watch';
import { activeKey, allKey, heldView, inboxTotal, resortAfterRefresh, scanning, shownKey } from '../state';
import { endHandOff, handOffToSnapshot, rowsIn, rowsOut, setNoteText, showNote, until, wait } from './bundleArchive';
import { dropSnapshot, freezeList, holdSnapshot, keepListScroll, listPlace, pickOnSnapshot, restoreListPlace, scrollListTo, snapshotHereOnce, snapshotUp, type ListPlace } from '../gmail-dom/snapshot';
import { refreshSpinner } from '../gmail-dom/spinner';
import { dbg } from '../debug';
import { isTicked } from '../gmail-dom/quietTick';
import { emailOpen, holdReaderFor, notePick, releaseReaderHold, shownEmailPane, splitPane } from '../gmail-dom/reader';
import { freezePane, unfreezePane } from '../gmail-dom/paneFreeze';
import { inboxEmailKept } from '../gmail-dom/keptEmail';
import { keepSearchText } from '../gmail-dom/searchHint';
import { cursorTo, pressBox } from '../gmail-dom/cursor';
import { sendPageKey } from '../probe/observe';
import { syncHome } from '../home/view';
import { HOME_KEY } from '../bundles/group';

const MAX_PAGES = 20;
/** How long a page may take to come: Gmail took 10s for one, live 2026-12-22 (Q152). */
const PAGE_MS = 15000;

/*
 * Refresh while reading in the right split: the read goes through the inbox
 * pages, which closes the email, and back on the bundle it stayed closed
 * (QA Q22, 2026-12-18; Gmail's own refresh keeps it open). The email stays
 * on screen as a still copy while the pages are read, and opens again.
 */
const readingId = () => shownEmailPane()?.querySelector<HTMLElement>('h2.hP')?.dataset.threadPermId ?? null;
function holdReading(): string | null {
  const id = splitPane() ? readingId() : null;
  if (!id || !freezePane(20000)) return null;
  holdReaderFor(20000);
  dbg('scan: the email being read stays on screen');
  return id;
}
async function reopenReading(id: string) {
  const done = () => {
    unfreezePane();
    releaseReaderHold();
  };
  const rows = visibleRows();
  const to = rows.findIndex((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + id);
  if (to < 0 || emailOpen()) {
    dbg('scan: the email read before does not open again', to);
    return done();
  }
  // Gmail scrolls the list after its cursor: it came back up to ten rows off
  // from where it was (live 2026-12-22, Q155).
  keepListScroll(3000);
  cursorTo(rows, to);
  sendPageKey('o', 'KeyO', 79, false, 'body');
  await until(() => readingId() === id, 2500);
  // The copy goes in the frame after the email is in, never before.
  requestAnimationFrame(done);
}

/*
 * A click on a row while a refresh reads the inbox pages (about a second): the
 * list on screen is a copy, Gmail's own rows are hidden under it, and the
 * click did nothing (live 2026-12-19, Q59). Keep it, and once the list is
 * back do what it asked on the real row: open the email, or tick or star it.
 */
export type Pick = { id: string; act: 'open' | 'tick' | 'star' | 'read' | 'cursor' };
export function pickAt(e: MouseEvent): Pick | { id: string; button: 'archive' | 'delete' | 'snooze' } | null {
  const snap = document.getElementById('gb-snap');
  if (!snap) return null;
  const inside = (el: Element) => {
    const b = el.getBoundingClientRect();
    return e.clientX >= b.left && e.clientX < b.right && e.clientY >= b.top && e.clientY < b.bottom;
  };
  const row = [...snap.querySelectorAll('tr.zA')].find(inside);
  const id = row?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id');
  if (!row || !id) return null;
  // Gmail's checkbox (td.oZ-x3) and star (td.apU) cells, else the row itself.
  const on = (sel: string) => [...row.querySelectorAll(sel)].some(inside);
  // Its own buttons while the mouse shows them (never during Refresh: hoverSnapshot).
  if (row.classList.contains('aqw') && on('li.bqX')) {
    if (on('li.bqX.SHFPQe')) return { id, act: 'read' };
    return { id, button: on('li.bqX.brq') ? 'archive' : on('li.bqX.bru') ? 'delete' : 'snooze' };
  }
  const act = on('td.oZ-x3, [role="checkbox"]') ? 'tick' : on('td.apU, .T-KT') ? 'star' : 'open';
  return { id, act };
}
/** Another click kept: shown on the copy at once, and in order. Only the last email clicked opens, after the rest. */
export function addPick<T extends { act?: string }>(kept: T[], pick: T & Pick): T[] {
  pickOnSnapshot(pick.id, pick.act);
  return [...kept.filter((k) => k.act !== 'open'), pick];
}
export async function replayPick(pick: Pick) {
  const rows = visibleRows();
  const to = rows.findIndex((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === pick.id);
  const row = rows[to];
  if (!row) return dbg('scan: the row clicked meanwhile is gone', pick.id);
  // Gmail went on to it by itself (e on the one before).
  if (pick.act === 'open' && splitPane()?.querySelector<HTMLElement>('h2.hP')?.dataset.threadPermId === pick.id.replace(/^#/, '')) return;
  dbg('scan: the click made meanwhile goes on', pick.act, pick.id);
  if (pick.act === 'read') {
    const btn = row.querySelector('li.bqX.SHFPQe');
    for (const type of ['mousedown', 'mouseup', 'click']) btn?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    return;
  }
  if (pick.act === 'tick') {
    const was = isTicked(row);
    // As a click on its checkbox: Gmail's cursor goes there too. (Else its x, on the cursor's row.)
    pressBox(row);
    if (await until(() => isTicked(row) !== was, 60)) return;
  }
  cursorTo(rows, to);
  if (pick.act === 'cursor') return;
  if (pick.act === 'tick') sendPageKey('x', 'KeyX', 88, false, 'body');
  else if (pick.act === 'star') sendPageKey('s', 'KeyS', 83, false, 'body');
  else {
    notePick(row); // the user's own pick: not an email Gmail opened by itself
    sendPageKey('o', 'KeyO', 79, false, 'body');
  }
}

const onPage = (p: number) => () => {
  const h = listHash();
  const ok = p === 1 ? inboxTab(h) === '' && !/\/p\d+$/.test(h) : h === `#inbox/p${p}`;
  return ok && !listLoading() && visibleRows().length > 0;
};

/** Page `p` of the inbox's search is on screen (or Gmail says it is empty). */
const onSearchPage = (p: number) => () => {
  const h = listHash();
  const ok = isInboxSearch(h) && (p === 1 ? !/\/p\d+$/.test(h) : h.endsWith(`/p${p}`));
  return ok && !listLoading() && (visibleRows().length > 0 || !!document.querySelector('div[role="main"] td.TC'));
};


/** Gmail's own refresh button above the list (div[act="20"], verified 2026-12-07). */
function clickGmailRefresh(): boolean {
  const b = [...document.querySelectorAll<HTMLElement>('div[act="20"]')].find((e) => e.offsetParent !== null);
  if (!b) return false;
  for (const type of ['mousedown', 'mouseup', 'click']) b.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  return true;
}

/**
 * Watches for Gmail's next server answer: a /sync/ request that starts
 * after now and completes. The page's resource timeline is shared with
 * content scripts, so no hooks into Gmail are needed.
 */
function syncAnswered() {
  const t0 = performance.now();
  let done = false;
  let po: PerformanceObserver | null = null;
  try {
    po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.startTime >= t0 - 5 && /\/sync\//.test(e.name)) done = true;
    });
    po.observe({ type: 'resource' });
  } catch {
    done = false;
  }
  return { done: () => done, stop: () => po?.disconnect() };
}

const listSig = () => visibleRows().map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') + (r.classList.contains('zE') ? 'u' : '')).join('|');

/** A hash the page read goes to itself: the inbox pages and its tabs. */
const scanHash = (h: string) => /^#inbox(\/p\d+)?$/.test(h) || /^#category\/[^/]+(\/p\d+)?$/.test(h) || isInboxSearch(h);

/** Stops the page read that is running, if any: the user went somewhere. */
let stopScan: (() => void) | null = null;

/**
 * Read every inbox page (and with refresh, ask Gmail for new mail first),
 * behind a note, then go back to where the user was.
 *
 * The user may go somewhere meanwhile (a bundle clicked, or passed over with
 * the arrow keys, or a Gmail link): the read stops at once, the frozen copy
 * goes, and their view shows. It used to go back to where it started and
 * leave the copy of the old list up over the real one (QA 2026-12-14, D46).
 */
export async function scanInbox(opts: { refresh?: boolean; sync?: { done: () => boolean; stop: () => void }; settle?: boolean } = {}): Promise<number | null> {
  if (scanning.peek()) return null;
  // A refresh the user asked for: the panel may sort the bundles again when it is done.
  if (opts.refresh) resortAfterRefresh();
  scanning.value = true;
  let hidden = false;
  let handedOff = false;
  let reading: string | null = null;
  let frozen = false;
  let stopped = false;
  let picks: Pick[] = [];
  const onPick = (e: MouseEvent) => {
    if (!frozen || stopped || !e.isTrusted || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const p = pickAt(e);
    if (!p || 'button' in p) return;
    picks = addPick(picks, p);
    e.preventDefault();
    e.stopPropagation();
    dbg('scan: click on', p.act, p.id, 'kept until the list is back');
  };
  // Show the bundles as the list stands again (copy down, highlight and header free).
  const unfreeze = (swapped: boolean) => {
    if (!frozen) return;
    frozen = false;
    holdSnapshot(false);
    if (swapped) dropSnapshot(true);
    heldView.value = null;
    keepSearchText(false);
    document.body.classList.remove('gb-refreshing');
    refreshSpinner(false);
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    stopScan = null;
    dbg('scan: stopped, the user went elsewhere');
    if (frozen) {
      // A copy the user's view replaces now (a bundle's preview), or Gmail's list as it is.
      holdSnapshot(false);
      dropSnapshot(false);
      unfreeze(false);
    }
    if (hidden) {
      hidden = false;
      rowsIn();
    }
    if (reading) {
      reading = null;
      unfreezePane();
      releaseReaderHold();
    }
    refreshSpinner(false);
    scanning.value = false;
  };
  stopScan = stop;
  // Where the read itself sent Gmail last; any other address is the user's.
  let expected = '';
  const step = (h: string) => {
    expected = cleanHash(h);
    goOwn(h);
  };
  const onHash = () => {
    if (location.hash !== expected && !scanHash(location.hash)) stop();
  };
  let back = '';
  let place: ListPlace | null = null;
  const isBack = () => location.hash === back && !listLoading() && visibleRows().length > 0;
  // A page that never came: nothing counted, and back to the list the user was
  // on (it used to leave them in the inbox).
  const giveUp = async () => {
    if (stopped) return null;
    dbg('scan: no answer from Gmail, back to', back);
    if (location.hash !== back) step(back);
    await until(() => stopped || isBack(), PAGE_MS);
    return null;
  };
  // The list stays as it is while the pages are read under a copy of it,
  // with the header and the panel highlight held on the same view. Only if it can't be copied do the rows go out
  // behind a note, as before.
  const hide = async (text: string) => {
    if (frozen || stopped) return;
    if (hidden) return setNoteText(text);
    const view = { key: activeKey.peek(), all: allKey.peek() };
    // Gmail redraws rows as the refresh button is pressed: sort Home's fresh rows
    // into their sections first, or the frozen copy shows one outside them (QA 2026-12-13).
    syncHome();
    // Reading in the right split: the copy is the narrow list beside the email,
    // not the full-width list drawn under it (QA Q73, 2026-12-19).
    if (reading) snapshotHereOnce();
    // and the toolbar as it is, the email's actions over the email included (Q77).
    if (freezeList(shownKey.peek() ?? '__list', listHash(), !isInboxView(), shownKey.peek() !== null, !!reading)) {
      frozen = true;
      if (shownKey.peek() === null && !isInboxView()) keepSearchText(true);
      heldView.value = view;
      document.body.classList.add('gb-refreshing');
      refreshSpinner(true);
      return;
    }
    hidden = true;
    await rowsOut(visibleRows());
    if (!stopped) showNote(text, '');
  };
  try {
    // A bundle picked just before (r right after an arrow key): let its list come in first (D49).
    // The spinner answers r at once; the copy goes up once the list is in.
    if (opts.settle) refreshSpinner(true);
    if (opts.settle) await until(() => stopped || (!pendingKey() && !snapshotUp() && !listLoading() && visibleRows().length > 0), 4000);
    if (stopped) return null;
    // A list Gmail widened to Trash and Spam comes back as the normal search.
    back = cleanHash(location.hash || '#inbox');
    expected = back;
    if (opts.refresh) reading = holdReading();
    // Home has its own order of rows: only a bundle's (or Gmail's) list.
    if (opts.refresh && !reading && activeKey.peek() !== HOME_KEY && !emailOpen()) place = listPlace();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('click', onPick, true);
    if (opts.refresh) await hide('Refreshing bundles…');
    // Gmail's own refresh button was clicked: the spinner is up, let its answer come in first.
    if (opts.sync) {
      await until(() => stopped || opts.sync!.done(), 2500);
      opts.sync.stop();
    }
    if (stopped) return null;
    inboxReadStart();
    // Gmail would open an email left open in the inbox again, and mark it read (keptEmail.ts).
    const viaSearch = !onPage(1)() && inboxEmailKept();
    if (viaSearch) dbg('scan: an email was left open in the inbox, reading its search');
    else if (!onPage(1)()) {
      step('#inbox');
      if (!(await until(() => stopped || onPage(1)(), PAGE_MS))) return await giveUp();
      if (stopped) return null;
    } else if (opts.refresh && !opts.sync) {
      const before = listSig();
      const answered = syncAnswered();
      if (clickGmailRefresh()) {
        // Gmail asks the server (/sync/…, ~0.4s) and redraws the list if
        // anything changed. Stop waiting once it has answered, rather than
        // waiting out a fixed time for a change that may never come.
        await until(() => stopped || listSig() !== before || answered.done(), 2500);
        answered.stop();
        if (listSig() === before && !stopped) await until(() => listSig() !== before, 120);
      } else answered.stop();
    }
    if (stopped) return null;
    // A sectioned inbox (Important first...) is not a page of the inbox, and
    // with category tabs each tab holds only part of it: its search holds all
    // of it. Category pages read one by one included the tabs Gmail did not
    // show, and those list mail outside the inbox (live 2026-12-20: 2.ko_biz
    // counted 896 with Promotions and Social on).
    const sections = viaSearch || inboxSectioned() || inboxHasTabs();
    const pageHash = (p: number) => (sections ? (p === 1 ? INBOX_SEARCH : `${INBOX_SEARCH}/p${p}`) : `#inbox/p${p}`);
    const isPage = (p: number) => (sections ? onSearchPage(p) : onPage(p));
    let complete = true;
    if (sections) {
      dbg('scan: sectioned inbox or tabs, reading its search');
      await hide('Refreshing bundles…');
      step(pageHash(1));
      if (!(await until(() => stopped || isPage(1)(), PAGE_MS))) return await giveUp();
      if (stopped) return null;
    }
    await wait(60); // let the panel read page 1 and Gmail's pager
    if (stopped) return null;
    const t = inboxTotal.peek();
    const size = t?.pageSize ?? 50;
    const pages = t?.total != null ? Math.min(MAX_PAGES, Math.ceil(t.total / size)) : MAX_PAGES;
    let read = 1;
    if (pages > 1) {
      await hide(`Reading inbox page 2${t?.total != null ? ` of ${pages}` : ''}…`);
      for (let p = 2; p <= pages && !stopped; p++) {
        setNoteText(`Reading inbox page ${p}${t?.total != null ? ` of ${pages}` : ''}…`);
        step(pageHash(p));
        if (!(await until(() => stopped || isPage(p)(), PAGE_MS)) || stopped) {
          complete = false;
          break;
        }
        await wait(150);
        if (stopped) break;
        read = p;
        // "of many": stop at the first page that isn't full.
        if (visibleRows().length < size) break;
        if (p === MAX_PAGES) complete = false; // more pages than read
      }
    }
    if (stopped) return null;
    inboxReadEnd(complete);
    dbg('scan: read pages', read, opts.refresh ? '(refresh)' : '');
    if (location.hash !== back) {
      step(back);
      // The list we left shows again at once from its snapshot.
      if (hidden && !frozen && snapshotUp()) {
        handOffToSnapshot();
        handedOff = true;
      }
      await until(() => stopped || isBack(), PAGE_MS);
    }
    return stopped ? null : read;
  } finally {
    inboxReadEnd(false); // stopped or failed on the way: nothing pruned (a no-op after the read's own end)
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('click', onPick, true);
    opts.sync?.stop();
    if (!stopped) {
      stopScan = null;
      if (handedOff) endHandOff();
      else if (hidden) rowsIn();
      // Back on the view we froze: its own list (or its usual snapshot) takes over.
      const home = isBack();
      const kept = picks; // set by the click listener
      // The list where it was, in the frame the copy goes (unless a click on a row was kept for it).
      if (home && place && !kept.length && !reading) {
        const there = restoreListPlace(place);
        // Under the copy until Gmail's cursor is on the row, then scrolled there and shown in one frame.
        if (!there()) await until(() => location.hash !== back || there(), 1500);
        if (location.hash === back) scrollListTo(place);
      }
      unfreeze(home && location.hash === back);
      if (home && kept.length) {
        // The user's click wins over the email they were reading.
        if (reading && kept.some((k) => k.act === 'open')) {
          unfreezePane();
          releaseReaderHold();
          reading = null;
        }
        void (async () => {
          for (const k of kept) await replayPick(k);
        })();
      }
      if (reading) {
        if (home) void reopenReading(reading);
        else {
          unfreezePane();
          releaseReaderHold();
        }
      }
      refreshSpinner(false);
      scanning.value = false;
    }
  }
}

/** Ask Gmail for new mail and rebuild the bundles from the whole inbox. */
export const refreshBundles = (opts: { settle?: boolean } = {}) => scanInbox({ refresh: true, ...opts });

// The read's own steps don't come here (goOwn): every other navigation is the user's.
onUserNav(() => stopScan?.());

/**
 * The panel has no refresh button of its own (the header
 * would be cluttered, and Gmail's refresh sits right beside it). A real click on
 * Gmail's toolbar refresh also rebuilds the bundles: let Gmail answer
 * first, then run the same refresh as r. Our own synthetic clicks on that
 * button are not trusted, so they don't come back here.
 */
export function hookGmailRefresh(): () => void {
  const onClick = (e: MouseEvent) => {
    if (!e.isTrusted || scanning.peek()) return;
    if (!(e.target as Element | null)?.closest?.('div[act="20"]')) return;
    dbg('gmail refresh clicked');
    // The spinner shows now, as it does for r; the read waits for Gmail's answer (QA 2026-12-14, D18).
    void scanInbox({ refresh: true, sync: syncAnswered() });
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
