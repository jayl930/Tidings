/**
 * A change to many conversations that are on further pages of the inbox, in
 * one go: Gmail is sent behind our list to a search that has them together
 * (../away.ts; lib/core/gather.ts says which search, and when), their rows
 * are ticked there, the toolbar's button is pressed once, and Gmail comes
 * back. The user sees nothing of it but their mail gone, which it was the
 * moment they pressed the key.
 *
 * What holds it to the mail it is for:
 * - Rows are known by the ids of their conversations. Only those that are in
 *   the command are ticked. What came in meanwhile, or has the label and was
 *   not on our screen, stands there and is left alone.
 * - The button is pressed in the very look that found exactly those rows
 *   ticked, no other one in that list, and the button there. Where it does
 *   not come to that in time, nothing is pressed: the list is thrown away as
 *   it is left, with the ticks in it.
 * - As many as stand on the first page are changed, and it is said which
 *   ('told' with `ids`). The core asks again for the others: by then these
 *   have left the inbox, and the next ones stand on that page.
 *
 * Gmail stays there until its notice is up, or the time for one: that is
 * what shows that it made the change. A row that goes, or stands there still,
 * is not gone by: in the list of a search it may stay. (Where no notice comes
 * the inbox is read, as after any change.) If the user wants something else
 * of Gmail meanwhile it goes sooner (`backAfter`).
 *
 * Nothing is lost where nothing comes of it: Gmail was told nothing then,
 * and the change goes the way it went before ('refused' with `among`).
 *
 * What it goes by, looked up on real Gmail:
 * - The search for Home has its rows 0.9-1.3s after its address was set, and
 *   Gmail is back on its inbox 0.1s after it was sent back (2026-12-25).
 * - The toolbar over the list of a search is that of the inbox, and its
 *   Archive (act 7) takes the conversations out of the inbox.
 * - With the list left after the press the notice stays, with its Undo
 *   (2026-12-24, over the inbox's list).
 * Not looked up yet, and why it is not in use: see lib/core/gather.ts.
 */
import { SEARCH } from '../../core/types';
import { isList, listButton, pageOf, pagerOf, readRows, systemNames, type ButtonAct, type Where } from '../dom';
import { atList } from '../peek';
import { press } from '../press';
import { searchHash } from '../search';
import { TICK_MS } from './several';
import type { Act, Change, Tools } from './way';

/** How long the list of the search gets to come (1.2-2.3s). Less than for a search that has no other way. */
export const GATHER_MS = 5_000;

/** Those whose rows are being ticked: the time for it runs. */
const ticking = new WeakSet<Act>();

/** The change is taken one step further, as things stand at this look. */
export function gather(job: Act, w: Where, change: Change, tools: Tools): void {
  const { loop, inbox, ticks, answers, behind } = tools;
  /** Nothing was told. `held`: it is asked for once more. Else it goes another way. */
  const giveUp = (held = false): void => {
    if (job.trip) behind.back(job.trip);
    loop.over({ type: 'refused', cmd: job.cmd, ...(held ? { held: true } : { among: true }) });
  };
  // (Whoever comes into Gmail's own search box is about to search: ours would write over what they type.)
  if (!job.trip && behind.box.isBusy()) return giveUp();
  if (!job.trip) {
    const there = atList(job, w, loop);
    if (!there) return there === false ? giveUp(true) : loop.late() ? giveUp() : undefined;
    // (A Refresh that is on its way would come to nothing, and ticks would stay in a list that is not on show.)
    if (loop.freshening() || ticks.leaving()) return loop.late() ? giveUp() : undefined;
    loop.unlimit();
    job.trip = behind.go(searchHash(job.among!.slice(SEARCH.length)), job, { ms: GATHER_MS });
    return;
  }
  const { trip } = job;
  // (The user has taken Gmail somewhere else: it is asked for again when that is over. Gmail back on its inbox by itself: not once more.)
  if (trip.over) return giveUp(pageOf(loop.env.hash()) === null);
  if (job.hurried) return giveUp(true);
  if (trip.left || trip.late || loop.late()) return giveUp();
  const { view } = trip;
  if (!view || !isList(view)) return;
  const all = readRows(view, systemNames(loop.env.doc));
  if (!all.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim())) return giveUp();
  // (Its count comes with its rows or a moment later: they are all there then.)
  if (!all.length || !pagerOf(view)) return;
  const wanted = new Set(job.ids);
  const rows = all.filter((r) => wanted.has(r.id));
  if (!rows.length) return giveUp();
  if (!ticking.has(job)) {
    ticking.add(job);
    loop.limit(TICK_MS);
  }
  const now = ticks.exactly(view, rows);
  const button = now && listButton(view, job.op.type as ButtonAct);
  if (!button) return;
  press(button);
  // (The rows of these that stand in the inbox's list, out of sight, are behind until it is back.)
  if (change.leaves) for (const r of now) inbox.takenOutUnseen(r.id);
  const told = answers.tell(job.cmd, job.op, now.map((r) => r.id), false, change, now.length < wanted.size);
  behind.backAfter(trip, () => answers.waits(told));
}
