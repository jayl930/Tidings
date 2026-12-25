/**
 * The star of a conversation, put on and taken off in its row of the list
 * on show. How a star comes off is known here and nowhere else (`takeOff`).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - One click on the star of a row puts the yellow star on, and the row
 *   says so 0.07-0.3s later. Gmail gives no notice for a star, and so no
 *   Undo: z sets it back the same way.
 * - One more click takes it off, but only where the user has set Gmail to
 *   use one kind of star. Where there are several, each click brings the
 *   next kind: 14 clicks in a row did not come back to none.
 * - Gmail's own key for it, s, takes it off there too, 0.05s after it was
 *   pressed. It is about the row Gmail's cursor is on, while none is
 *   ticked. A row gets that cursor as its box is ticked, and is taken to
 *   keep it as the box is unticked again (not looked up yet).
 * - Gmail's keys are turned off unless the user turned them on in its
 *   settings. A key does nothing then, and Gmail shows no cursor.
 *
 * So a star comes off by the key, and by a click where the key is of no
 * use. The click is made once, and only on a yellow star: it either takes
 * that off, or brings another kind, and one more click would only bring the
 * next. (That other kind is then left behind on the mail: with Gmail's keys
 * turned off nothing known here takes it off.)
 *
 * Not known yet: the star in Gmail's reader. An email that is up there is
 * starred in its row, once the list is back.
 */
import type { ThreadId } from '../../core/types';
import { cursorRow, isYellow, readRows, starOf, systemNames, type Row } from '../dom';
import { pressKey, tap } from '../press';
import { refused, type Act, type Way } from './way';

/** How long Gmail gets to bring its cursor to a row that was ticked (0.05s), before its keys are taken to be turned off. */
export const CURSOR_MS = 300;
/** How long Gmail gets to show that a star came off, after its key and after a click (0.05-0.3s). */
export const OFF_MS = 1_000;

/** The rows of a change in the list on show. None when one of them is not there. */
function rowsOf(job: Act, view: HTMLElement): Row[] | null {
  const wanted = new Set(job.ids);
  const rows = readRows(view, systemNames(view.ownerDocument)).filter((r) => wanted.has(r.id));
  return rows.length === wanted.size ? rows : null;
}

/** A star is put on: one click on each. As with a row's own buttons, all of the rows have to be there and have none yet, and no tick made here may stand. */
export const putOn: Way = (job, view, change, { loop, ticks, answers }) => {
  if (ticks.standing(view)) {
    if (ticks.stuck()) loop.over(refused(job));
    return;
  }
  const stars = (rowsOf(job, view) ?? []).flatMap((r) => (r.facts.starred ? [] : (starOf(r.el) ?? [])));
  if (stars.length !== job.ids.length) return loop.over(refused(job));
  for (const star of stars) tap(star);
  answers.tell(job.cmd, job.op, job.ids, false, change);
};

/** The star that is coming off, and how far that is. */
interface Taking {
  id: ThreadId;
  /** What was done for it last: its row was ticked, for Gmail's cursor; Gmail's key was pressed; the star was clicked. */
  did: 'tick' | 'key' | 'click';
  /** Until when Gmail has time to show what comes of it. */
  until: number;
  /** No cursor came to a row that was ticked for this change: Gmail's keys are turned off. */
  deaf: boolean;
}
const taking = new WeakMap<Act, Taking>();

/**
 * Stars are taken off, one row after the other, each looked at again until
 * it says that it has none. Gmail is said to have been told once all of
 * them are off: its rows have shown it by then, and that is the proof. When
 * it comes to a star that does not come off, the change is refused, and
 * what has come off so far a read of the inbox tells.
 */
export const takeOff: Way = (job, view, change, { loop, inbox, ticks, answers }) => {
  const now = loop.env.now();
  const refuse = (): void => loop.over(refused(job));
  const rows = rowsOf(job, view);
  // (A star put on a moment ago goes off and on again by itself: a row that has none just then proves nothing.)
  if (rows && !inbox.starsStand(rows)) return;
  let at = taking.get(job);
  if (!rows || (!at && rows.some((r) => !r.facts.starred))) return refuse();
  const row = rows.find((r) => r.facts.starred);
  if (!row) {
    const told = answers.tell(job.cmd, job.op, job.ids, false, change);
    for (const id of job.ids) told.seen.add(id);
    return;
  }
  const did = (what: Taking['did'], ms: number, deaf: boolean): Taking => {
    at = { id: row.id, did: what, until: now + ms, deaf };
    taking.set(job, at);
    return at;
  };
  const deaf = !!at?.deaf;
  const t = at?.id === row.id ? at : did('tick', deaf ? 0 : CURSOR_MS, deaf);
  const late = now >= t.until;
  const star = starOf(row.el)!;
  if (t.did === 'click') return late || !isYellow(star) ? refuse() : undefined;
  if (t.did === 'key' && !late) return;
  if (t.did === 'tick') {
    const onIt = (): boolean => cursorRow(view) === row.el;
    // The row stays ticked until Gmail's cursor is on it.
    job.ticking = !onIt() && !late;
    if (job.ticking) return void ticks.exactly(view, [row]);
    // Neither the key nor the click while a row is ticked: they could be taken to be about that one.
    if (!ticks.exactly(view, [])) return now >= t.until + OFF_MS ? refuse() : undefined;
    if (onIt()) {
      pressKey(view.ownerDocument, 's');
      return void did('key', OFF_MS, false);
    }
    t.deaf = true;
  }
  if (!isYellow(star)) return refuse();
  tap(star);
  did('click', OFF_MS, t.deaf);
};
