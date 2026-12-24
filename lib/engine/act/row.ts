/**
 * A change to one conversation, with its row's own button in the list on
 * show. The row is looked up by the conversation's id at this very moment,
 * and the button is the one that sets the state asked for: a button that is
 * not there is not pressed (an email that is unread has no "Mark as
 * unread").
 *
 * Whether a row's own button leaves the other ticked rows alone was not
 * looked up on real Gmail, so none is pressed while a tick made here still
 * stands.
 */
import { readRows, rowButton, systemNames, type ButtonAct } from '../dom';
import { tap } from '../press';
import { refused, type Way } from './way';

export const byRow =
  (button: ButtonAct): Way =>
  (job, view, change, { loop, inbox, ticks, answers }) => {
    // Ticks of a change before that Gmail does not take off (`tidy`, in ticks.ts, tries at every look): rather not
    // made at all than made to those rows too.
    if (ticks.standing(view)) {
      if (ticks.stuck()) loop.over(refused(job));
      return;
    }
    const row = readRows(view, systemNames(loop.env.doc)).find((r) => r.id === job.ids[0]);
    const b = row && rowButton(row.el, button);
    if (!b) return loop.over(refused(job));
    tap(b);
    if (change.leaves) inbox.takenOut([row]);
    answers.tell(job.cmd, job.op, job.ids, false, change);
  };
