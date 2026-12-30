/**
 * One page of a search is gone through for a job of ours (lib/app/oldMail.ts):
 * Gmail is sent there behind our list, the rows that are picked are ticked, the
 * toolbar's button is pressed once, and Gmail comes back. It is done as in
 * gather.ts, which tells what it goes by. Only here nobody knows beforehand
 * which mail it is: that is asked once, with the rows and the count in sight,
 * and from then on it goes by the ids alone.
 */
import type { FoundPage, FoundRow } from '../../core/port';
import { SEARCH } from '../../core/types';
import { isList, listButton, pageOf, pagerOf, readRows, rowsOnShow, systemNames, totalSaid, type ListAct, type Row, type Where } from '../dom';
import { atList } from '../peek';
import { press } from '../press';
import { searchHash } from '../search';
import { GATHER_MS } from './gather';
import { TICK_MS } from './several';
import { later, refused, type Act, type Change, type Tools } from './way';

const LAST = 'data-legacy-last-message-id';
const found = (r: Row): FoundRow => ({ ...r.facts, last: r.el.querySelector(`[${LAST}]`)?.getAttribute(LAST) ?? null });

/** It is taken one step further, as things stand at this look. */
export function onPage(job: Act, w: Where, change: Change, { loop, inbox, ticks, answers, behind, taken }: Tools): void {
  const part = job.part!;
  const giveUp = (held = false): void => {
    if (job.trip) behind.back(job.trip);
    loop.over((held ? later : refused)(job));
  };
  if (!job.trip) {
    // (Whoever comes into Gmail's own search box is about to search.)
    if (behind.box.isBusy()) return giveUp(true);
    const there = atList(job, w, loop);
    if (!there || loop.freshening() || ticks.leaving()) return there === false || loop.late() ? giveUp(true) : undefined;
    loop.unlimit();
    const to = searchHash(part.list.slice(SEARCH.length));
    job.stamp = loop.env.now();
    job.trip = behind.go(part.page > 1 ? `${to}/p${part.page}` : to, job, { ms: GATHER_MS });
    return;
  }
  const { trip } = job;
  if (trip.over) return giveUp(pageOf(loop.env.hash()) === null || taken(job.stamp));
  if (job.hurried) return giveUp(true);
  if (trip.left || trip.late || loop.late()) return giveUp();
  const { view } = trip;
  if (!view || !isList(view)) return;
  const list = rowsOnShow(view);
  let rows = readRows(list, systemNames(loop.env.doc));
  if (!part.picked) {
    const nothing = !rows.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim());
    const count = pagerOf(view);
    if (!nothing && (!rows.length || !count)) return;
    // (After its last page Gmail may show the first one again.)
    const past = nothing || (part.page > 1 && count!.from === 1);
    const page: FoundPage = past ? { n: part.page, to: 0, total: 0, says: '' } : { n: part.page, to: count!.to, total: count!.total, says: totalSaid(view) };
    job.ids = part.picks(past ? [] : rows.map(found), page);
    part.picked = true;
    if (!job.ids.length) {
      behind.back(trip);
      return loop.over({ type: 'refused', cmd: job.cmd, none: true });
    }
    loop.limit(TICK_MS);
  }
  const wanted = new Set(job.ids);
  rows = rows.filter((r) => wanted.has(r.id));
  const now = rows.length === wanted.size ? ticks.exactly(list, rows) : null;
  const button = now && listButton(view, job.op.type as ListAct);
  if (!button || !ticks.can(button)) return;
  press(button);
  if (change.leaves) for (const id of job.ids) inbox.takenOutUnseen(id);
  const told = answers.tell(job.cmd, job.op, job.ids, false, change, true);
  behind.backAfter(trip, () => answers.waits(told));
}
