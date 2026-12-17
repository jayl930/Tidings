/*
 * e on an open email with no reading pane (no split), in a bundle or Home.
 * Bundles and Home are Gmail searches, and Gmail keeps a search's open
 * email on screen after e: only its Inbox chip goes (QA 2026-12-14 D38).
 * In the inbox Gmail goes back to the list (its default, auto-advance off).
 * Jay picked the same here (2026-12-17, option A): once Gmail has archived
 * it, close the email; back in the list, the archived row slides out like
 * an e on a row, and the cursor sits on the next one.
 */
import { dbg } from '../debug';
import { emailOpen } from '../gmail-dom/reader';
import { visibleRows } from '../gmail-dom/selectors';
import { isInboxName } from '../gmail-dom/system';
import { undoToast } from '../gmail-dom/watch';
import { isOut, rowOut } from './rowOut';

/** Gmail drops the open email's Inbox chip ~40-100ms after e (verified 2026-12-11). */
const ARCHIVE_WAIT = 1500;
/** How long the list may take to come back after u. */
const LIST_WAIT = 2500;

const openId = () => {
  const id = document.querySelector('h2.hP[data-thread-perm-id]')?.getAttribute('data-thread-perm-id');
  return id ? '#' + id : null;
};

function inboxChip(): boolean {
  const h = document.querySelector('h2.hP[data-thread-perm-id]');
  return [...(h?.parentElement?.querySelectorAll('.hN[data-name]') ?? [])].some((c) => isInboxName(c.getAttribute('data-name')!));
}

const rowFor = (id: string) =>
  visibleRows().find((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === id) as HTMLElement | undefined;

const noResults = () =>
  [...document.querySelectorAll<HTMLElement>('div[role="main"] td.TC')].some((td) => td.offsetParent !== null && !!td.textContent?.trim());

let run = 0;

/**
 * Call when Gmail's own e has just gone to the open email. `close` sends
 * Gmail's u (back to the list); `removes` says the list drops archived rows
 * (a bundle: in:inbox), as opposed to Home, where the row stays. `onEmpty`
 * runs when that was the bundle's last conversation.
 */
export function archiveAndGoBack(close: () => void, removes: boolean, onEmpty: () => void) {
  const id = openId();
  if (!id) return;
  const mine = ++run;
  const t0 = performance.now();
  const toastBefore = undoToast();
  const waitArchive = () => {
    if (mine !== run) return;
    // Gmail went on by itself (its auto-advance is on, or it closed the email): leave it.
    if (!emailOpen() || openId() !== id) return dbg('archive back: Gmail moved on itself');
    const done = !inboxChip() || (undoToast() && undoToast() !== toastBefore);
    if (!done) {
      if (performance.now() - t0 < ARCHIVE_WAIT) requestAnimationFrame(waitArchive);
      else dbg('archive back: no sign of the archive, email stays');
      return;
    }
    dbg('archive back: archived in', Math.round(performance.now() - t0), 'ms, closing');
    close();
    const t1 = performance.now();
    const waitList = () => {
      if (mine !== run) return;
      // Gmail's list is back (or its "No messages matched" for an emptied bundle).
      if (emailOpen() || (!visibleRows().length && !noResults())) {
        if (performance.now() - t1 < LIST_WAIT) requestAnimationFrame(waitList);
        return;
      }
      const row = rowFor(id);
      if (!removes) return; // Home keeps the row (only its Inbox chip went)
      if (!visibleRows().some((r) => r !== row && !isOut(r))) return onEmpty();
      if (!row || isOut(row)) return; // Gmail already took it out
      dbg('archive back: row slides out');
      rowOut(row, () => {}, false);
    };
    requestAnimationFrame(waitList);
  };
  requestAnimationFrame(waitArchive);
}

