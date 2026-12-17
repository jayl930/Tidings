/*
 * e on a row in Home: Home is a search that doesn't care
 * whether a mail is in the inbox, and Gmail keeps an archived row in a
 * search list (only its Inbox chip goes, verified live). So the row stays
 * where it is: no slide-out (that hid the row, and it came back when Gmail
 * kept it). Gmail's e still needs the row ticked, and Gmail leaves it ticked
 * afterwards, so the tick and the ticked colour are hidden while Gmail
 * works, and the row is unticked once the archive is done.
 */
import { dbg } from '../debug';
import { sendPageKey } from '../probe/observe';
import { isInboxName } from '../gmail-dom/system';
import { isTicked, quietTick } from '../gmail-dom/quietTick';

/** Gmail drops the Inbox chip ~100ms after e (verified 2026-12-11). */
const GIVE_UP = 2000;

const hasInboxChip = (row: Element) => [...row.querySelectorAll('div.at[title]')].some((c) => isInboxName(c.getAttribute('title')!));
const ticked = isTicked;

/**
 * Archive `row` (the row under Gmail's cursor) and leave it on screen, unticked.
 * Verified live 2026-12-11: after x e Gmail drops the Inbox chip within ~40ms
 * and keeps the row ticked (class x7); * n (select none) unticks it at once.
 */
export function archiveInPlace(row: HTMLElement) {
  const quiet = quietTick(row, GIVE_UP + 1000);
  sendPageKey('x', 'KeyX', 88, false, 'active');
  sendPageKey('e', 'KeyE', 69, false, 'active');
  const t0 = performance.now();
  const since = () => performance.now() - t0;
  const release = () => {
    quiet();
    dbg('archive in place: done in', Math.round(since()), 'ms');
  };
  const untick = () => {
    // Select none: unticks without depending on where Gmail's cursor is now.
    if (row.isConnected && ticked(row)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
    }
    setTimeout(release, 30);
  };
  // A mail already out of the inbox has no chip to wait for: give Gmail a moment.
  const minWait = hasInboxChip(row) ? 30 : 300;
  const poll = () => {
    if (!row.isConnected || !hasInboxChip(row) || since() > GIVE_UP) return untick();
    setTimeout(poll, 30);
  };
  setTimeout(poll, minWait);
}
