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
import { isOut, rowsLeaving } from '../keys/rowOut';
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
  // A row of ours on its way out, hidden already (display none) while Gmail
  // still has it: the rows below have closed up with their own motion. Read
  // as a drift they jumped back down a row and glided up again, a second
  // time ("tick tick", l taking off the bundle's label, Jay 2026-12-21).
  if (rowsLeaving() || visibleRows().some((r) => isOut(r))) return;
  settleRows(was.tops, 'list drift: rows settled');
}

/*
 * Gmail can also show a row it put in earlier with nothing in the list
 * changing: on Home, after the first change since entering it, the starred
 * mail sat in the list with no size for ~45s and then showed (live
 * 2026-12-21, Q127). No read of ours ran then: the row popped in, the rows
 * below jumped, and the next read ran the motion again from the old places.
 * The list's box grows or shrinks then: its size is watched too, and that
 * looks at the list before the frame is painted.
 */
let box: Element | null = null;
let boxWatch: ResizeObserver | null = null;
let driftHash: () => string | null = () => null;

/** From each read: the list's rows box (`hash` tells when a look is wanted now). */
export function watchListBox(el: Element | null, hash: () => string | null): void {
  driftHash = hash;
  if (el === box) return;
  boxWatch ??= new ResizeObserver(() => {
    const h = driftHash();
    if (h) noteListDrift(h);
  });
  if (box) boxWatch.unobserve(box);
  box = el;
  if (el) boxWatch.observe(el);
}

/** Off the list (an email opened, another view): the next read starts afresh. */
export function forgetListDrift(): void {
  last = null;
}
