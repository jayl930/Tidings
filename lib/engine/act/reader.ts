/**
 * A change to the email Gmail's reader has up: with the button in the
 * reader's toolbar, or with none, where Gmail makes it by itself. The list
 * Gmail keeps is out of sight meanwhile: the row in it is behind from here
 * on.
 */
import { readerButton, type ReaderAct } from '../dom';
import { press } from '../press';
import { refused, type Way } from './way';

export const byToolbar =
  (button: ReaderAct): Way =>
  (job, _view, change, { loop, inbox, answers }) => {
    const id = job.ids[0]!;
    const b = readerButton(loop.env.doc, button);
    if (!b) return loop.over(refused(job));
    press(b);
    if (change.leaves) inbox.takenOutUnseen(id);
    const t = answers.tell(job.cmd, job.op, job.ids, false, change);
    if (change.parts) answers.part(id, t);
  };

/**
 * Nothing is pressed: that the email is up is all it takes. Gmail gives no
 * notice then, and nothing it has on show there tells the change: it counts
 * as made at once, and nobody waits for more.
 */
export const byItself: Way = (job, _view, change, { answers }) => {
  const t = answers.tell(job.cmd, job.op, job.ids, false, { ...change, quiet: true });
  for (const id of job.ids) t.seen.add(id);
};
