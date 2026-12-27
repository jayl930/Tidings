/**
 * A change to several conversations goes the way a user of Gmail's would
 * make it, so that Gmail has one notice with one Undo for all of them:
 * exactly their rows are ticked in the list on show, and the toolbar's
 * button is pressed once. Every one of them has to be a row of that
 * list, one that does not say so already (as with a row's own button):
 * else nothing is ticked at all. Ticks that are not for this change go
 * first. The button is pressed in the very look that found the ticks
 * right and the button there. Until then it is all looked at again.
 *
 * What it goes by, looked up on real Gmail:
 * - Several conversations are changed at once the way a user would: their
 *   rows are ticked (a click on each box, which shows at once) and the
 *   list's toolbar button is pressed once (the mouse going down and up).
 *   All rows leave or change 0.1-0.3s later, and one notice offers one
 *   Undo for all of them (live 2026-12-24, also while the list is hidden).
 * - Of the toolbar's "Mark as read" and "Mark as unread" only the one that
 *   applies to the ticked rows is on show, some 50ms after the ticks
 *   changed (live 2026-12-24). A button is pressed only while it is on
 *   show, so a change to several is looked at again until it is.
 * - A button can say for a moment after the ticks changed that it cannot be
 *   pressed (Snooze's does, live round 23): ready.ts waits for it.
 * - Such a change is one change like any other: it waits for its turn with
 *   nothing ticked yet, and the next one waits for its one notice. Its
 *   ticks do not wait for that: they go as soon as its rows have shown it.
 */
import { listButton, readRows, rowButton, systemNames, type ButtonAct } from '../dom';
import { press } from '../press';
import { refused, type Way } from './way';

/** How long Gmail gets to have exactly the rows of a change ticked and its button there (at once), before the change is given up. */
export const TICK_MS = 2_000;

export const byTicks =
  (button: ButtonAct): Way =>
  (job, view, change, { loop, inbox, ticks, answers }) => {
    const wanted = new Set(job.ids);
    const rows = readRows(view, systemNames(loop.env.doc)).filter((r) => wanted.has(r.id));
    if (rows.length !== wanted.size || rows.some((r) => !rowButton(r.el, button))) return loop.over(refused(job));
    if (!job.ticking) {
      job.ticking = true;
      loop.limit(TICK_MS);
    }
    const now = ticks.exactly(view, rows);
    const b = now && listButton(view, button);
    // (It is there and says that it cannot be pressed yet: it is as if it were not.)
    if (!b || !ticks.can(b)) {
      if (loop.late()) loop.over(refused(job));
      return;
    }
    press(b);
    if (change.leaves) inbox.takenOut(now);
    answers.tell(job.cmd, job.op, job.ids, false, change);
  };
