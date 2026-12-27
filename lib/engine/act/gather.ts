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
 * - As many as stand on one page are changed, and it is said which ('told'
 *   with `ids`). The core asks again for the others, and the search is made
 *   anew for them.
 *
 * What Gmail shows then was not looked up (a label with more than a page of
 * mail). The next ones may have moved up to the first page. Or the rows
 * archived a moment ago stand there still: Gmail holds back for up to 20s what
 * it was told, so its search may not know of it yet. So a page that has none
 * of those that are asked for is gone past, to the next one, for as long as
 * there is one (PAGES). There the rest of them stand. What no page has goes
 * the old way.
 *
 * Gmail stays there until its notice is up, or the time for one: that is
 * what shows that it made the change. A row that goes, or stands there still,
 * is not gone by: in the list of a search it stands for 0.8s. (Where no notice
 * comes the inbox is read, as after any change.) If the user wants something
 * else of Gmail meanwhile it goes sooner (`backAfter`). The wait costs the 30
 * to 60ms the notice takes, and is kept for one reason: that the notice and
 * its Undo outlast the way back was seen with the notice up, and what becomes
 * of one that is still to come was not.
 *
 * Nothing is lost where nothing comes of it: Gmail was told nothing then,
 * and the change goes the way it went before ('refused' with `among`).
 *
 * The same way back: mail that was archived or deleted is ticked in the list of
 * a search for its label, and moved back with Move to Inbox. That button was
 * seen beside Archive over such a list, and never pressed there. Where it is not
 * found, or nothing comes of it, they go back one by one, by their ids.
 *
 * What it goes by, looked up on real Gmail (2026-12-25, round 18, a label
 * with less than one page of mail):
 * - The search has its rows 0.57-0.78s after its address was set, all of
 *   them at once, the same mail as the label's in the inbox. So the first
 *   look that has rows has them all. (Were it not so: what a look did not
 *   have is asked for again.)
 * - Ticks, Archive and Undo work with Gmail's column out of sight.
 * - The notice, with Undo, is up 32-60ms after the press. The rows leave that
 *   list after 0.8s. Back on the inbox 0.1s after the press the notice stays,
 *   and its Undo brings all of it back.
 * - Copies of the ticked rows stand in the page out of sight, ticked, and so
 *   do toolbars with an Archive button: `rowsOnShow` and `listButton`, in
 *   ../dom.ts, pass them over.
 */
import { SEARCH, type ThreadId } from '../../core/types';
import { isList, listButton, pageOf, pagerOf, readRows, rowsOnShow, systemNames, type ListAct, type Where } from '../dom';
import { atList } from '../peek';
import { press } from '../press';
import { searchHash } from '../search';
import { TICK_MS } from './several';
import type { Act, Change, Tools } from './way';

/** How long the list of the search gets to come (1.2-2.3s). Less than for a search that has no other way. */
export const GATHER_MS = 5_000;

/** So many pages of the search are gone through at the most. */
export const PAGES = 6;

/** How far a change is: the page of the search it is at, what stood on those before, and whether its rows are being ticked (the time for that runs). */
interface Walk {
  page: number;
  seen: Set<ThreadId>;
  ticking: boolean;
  /** When Gmail was sent there. */
  since: number;
}
const walks = new WeakMap<Act, Walk>();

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
    walks.set(job, { page: 1, seen: new Set(), ticking: false, since: loop.env.now() });
    return;
  }
  const { trip } = job;
  const walk = walks.get(job)!;
  // (The user has taken Gmail somewhere else, or to its inbox by Gmail's own "Inbox": it is asked for again when that is over. Gmail back there by itself: not once more.)
  if (trip.over) return giveUp(pageOf(loop.env.hash()) === null || tools.taken(walk.since));
  if (job.hurried) return giveUp(true);
  if (trip.left || trip.late || loop.late()) return giveUp();
  const { view } = trip;
  if (!view || !isList(view)) return;
  // (Not the copies Gmail keeps of ticked rows out of sight.)
  const list = rowsOnShow(view);
  const all = readRows(list, systemNames(loop.env.doc));
  if (!all.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim())) return giveUp();
  // (They come all at once. Its count, which may come a moment later, is not waited for.)
  if (!all.length) return;
  const wanted = new Set(job.ids);
  const rows = all.filter((r) => wanted.has(r.id));
  if (!rows.length) {
    // (The page before is on show until the next one is in.)
    if (all.every((r) => walk.seen.has(r.id))) return;
    // Whether there is a next one its count says, which may come a moment after the rows.
    const count = pagerOf(view);
    if (!count) return;
    if (count.to === count.total || walk.page === PAGES) return giveUp();
    for (const r of all) walk.seen.add(r.id);
    return behind.further(trip, `${searchHash(job.among!.slice(SEARCH.length))}/p${++walk.page}`, GATHER_MS);
  }
  if (!walk.ticking) {
    walk.ticking = true;
    loop.limit(TICK_MS);
  }
  const now = ticks.exactly(list, rows);
  const button = now && listButton(view, job.op.type as ListAct);
  if (!button || !ticks.can(button)) return;
  press(button);
  // (The rows of these that stand in the inbox's list, out of sight, are behind until it is back.)
  if (change.leaves) for (const r of now) inbox.takenOutUnseen(r.id);
  else if (job.op.type === 'inbox') inbox.comingBack(now.map((r) => r.id));
  const told = answers.tell(job.cmd, job.op, now.map((r) => r.id), false, change, now.length < wanted.size);
  behind.backAfter(trip, () => answers.waits(told));
}
