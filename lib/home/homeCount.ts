/**
 * Home's panel count while the user works in a bundle (QA Q117, 2026-12-21).
 * Home's count is read from Home's own list, so a star put on (or taken off)
 * a mail in a bundle left Home's count as it was until Home was visited, and
 * then it jumped. Here each bundle row is checked against Home's search as it
 * changes in place: a row that starts (or stops) matching moves Home's count
 * by one, and reading or marking unread a row Home holds moves its unread.
 * Mail leaving the list (archive, delete) is left to Home's next visit.
 *
 * On Home itself a row whose star came off stays on screen until Home is
 * opened again, and it stayed in the count with it: the panel kept the old
 * number on every other bundle too (QA Q165, 2026-12-22). stillHome() leaves
 * out the rows that matched on this visit and no longer do.
 */
import { HOME_KEY, homeQuery } from '../bundles/group';
import type { ThreadRow } from '../gmail-dom/rows';
import { liveCounts, settings } from '../state';
import { dbg } from '../debug';
import { queryPred, type Pred } from './query';
import { rowFacts } from './view';

let seen = new Map<string, { home: boolean; unread: boolean }>();
let seenKey: string | null = null;
let predQ = '';
let pred: Pred | null = null;

/** Start over on another list, or when Home's search was changed. */
function startOn(key: string): Pred | null {
  if (key !== seenKey) {
    seen = new Map();
    seenKey = key;
  }
  const q = homeQuery(settings.peek().home);
  if (q !== predQ) {
    predQ = q;
    pred = queryPred(q);
    seen.clear();
  }
  return pred;
}

/** Home's own rows, without those that stopped matching Home while on screen. */
export function stillHome(rows: ThreadRow[]): ThreadRow[] {
  const p = startOn(HOME_KEY);
  if (!p) return rows;
  return rows.filter((r) => {
    if (!r.id || !r.el) return true;
    const home = p(rowFacts(r.el, r));
    // Only a row seen to match: one Home's search holds for a reason the row does not show stays.
    if (home) seen.set(r.id, { home, unread: r.unread });
    return home || !seen.has(r.id);
  });
}

export function trackHomeFacts(key: string, rows: ThreadRow[]): void {
  if (key === HOME_KEY) return;
  const pred = startOn(key);
  if (!pred) return;
  let dt = 0;
  let du = 0;
  for (const r of rows) {
    if (!r.id || !r.el) continue;
    // Every row of a bundle is in the inbox (Gmail shows no Inbox chip on them).
    const f = { ...rowFacts(r.el, r), inbox: true };
    const home = pred(f);
    const was = seen.get(r.id);
    seen.set(r.id, { home, unread: f.unread });
    if (!was) continue;
    if (was.home !== home) {
      dt += home ? 1 : -1;
      if (home ? f.unread : was.unread) du += home ? 1 : -1;
    } else if (home && was.unread !== f.unread) du += f.unread ? 1 : -1;
  }
  if (!dt && !du) return;
  const lc = liveCounts.peek();
  const h = lc[HOME_KEY];
  if (!h) return;
  const total = Math.max(0, h.total + dt);
  const unread = Math.max(0, Math.min(total, h.unread + du));
  dbg('home count from a bundle row', dt, du, total, unread);
  liveCounts.value = { ...lc, [HOME_KEY]: { total, unread } };
}
