/**
 * A change to the email Gmail's reader has up, with the button in the
 * reader's toolbar. The list Gmail keeps is out of sight meanwhile: the row
 * in it is behind from here on.
 */
import { readerButton, type ButtonAct } from '../dom';
import { press } from '../press';
import { refused, type Way } from './way';

export const byToolbar =
  (button: ButtonAct): Way =>
  (job, _view, change, { loop, inbox, answers }) => {
    const id = job.ids[0]!;
    const b = readerButton(loop.env.doc, button);
    if (!b) return loop.over(refused(job));
    press(b);
    if (change.leaves) inbox.takenOutUnseen(id);
    const t = answers.tell(job.cmd, job.op, job.ids, false, change);
    if (change.parts) answers.part(id, t);
  };
