/*
 * Gmail redraws the list on its own now and then: a search it runs again
 * in the background takes in new mail, or lets go of mail archived on
 * another device. A bundle is such a search. The new row popped in and the
 * rows below jumped a row down (or up, for a row gone), with nothing done
 * here (live 2026-12-21, Q126). New rows come in and the rest glide, as
 * they do when a bundle opens with mail newer than its copy. Also beside
 * an email being read in the right split, where the list stays on screen.
 */
import { stillFor, fillingLabel, swappingLabel } from '../keys/relabel';
import { isOut } from '../keys/rowOut';
import { listScroller, rowId, settleRows, snapshotUp } from './snapshot';
import { visibleRows } from './selectors';

/** The user's own moves (keys, clicks) change the list with motions of their own. */
const QUIET_MS = 3000;

let last: { hash: string; scroll: number; tops: Map<string, number>; ids: string } | null = null;

/** The list as it stands, for the next look. */
function take(hash: string): typeof last {
  const tops = new Map<string, number>();
  for (const r of visibleRows()) {
    const id = rowId(r);
    if (id) tops.set(id, r.getBoundingClientRect().top);
  }
  return { hash, scroll: listScroller()?.scrollTop ?? 0, tops, ids: [...tops.keys()].join(',') };
}

/**
 * Called on every read of a bundle's list that Gmail has drawn (no email
 * open, or one open beside it in the right split). The first read of a
 * list only takes note.
 */
export function noteListDrift(hash: string): void {
  const now = take(hash);
  const was = last;
  last = now;
  if (!was || !now || was.hash !== hash || was.ids === now.ids || was.scroll !== now.scroll) return;
  if (stillFor() < QUIET_MS || snapshotUp() || fillingLabel() || swappingLabel()) return;
  if (visibleRows().some((r) => isOut(r))) return;
  settleRows(was.tops, 'list drift: rows settled');
}

/** Off the list (an email opened, another view): the next read starts afresh. */
export function forgetListDrift(): void {
  last = null;
}
