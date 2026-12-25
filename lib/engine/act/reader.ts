/**
 * A change to the email Gmail's reader has up: with the button in the
 * reader's toolbar, or with none, where Gmail makes it by itself. The list
 * Gmail keeps is out of sight meanwhile: the row in it is behind from here
 * on.
 *
 * What it goes by, looked up on real Gmail (2026-12-25):
 * - "Mark as unread" pressed in the step in which an unread email comes up
 *   does nothing: Gmail stays in it, and it ends up read (6 of 6). Pressed
 *   40ms later or more it is taken (9 of 9), and in an email that was read
 *   before at once (12 of 12). So it waits for that (FRESH_MS), also where it
 *   is not known how the email was.
 */
import type { ThreadId } from '../../core/types';
import { readerButton, type ReaderAct } from '../dom';
import { press } from '../press';
import { refused, type Tools, type Way } from './way';

/** So long after an unread email came up Gmail takes "Mark as unread" for it. */
export const FRESH_MS = 50;

/** How long the button is not to be pressed yet, ms. */
function early(id: ThreadId, button: ReaderAct, { loop, inbox, answers }: Tools): number {
  if (button !== 'unread') return 0;
  const last = answers.since(id).find((t) => t.op.type === 'read');
  const wasRead = last ? last.said && last.op.type === 'read' && last.op.on : inbox.row(id)?.facts.unread === false;
  return wasRead ? 0 : FRESH_MS - (loop.env.now() - loop.upSince());
}

export const byToolbar =
  (button: ReaderAct): Way =>
  (job, _view, change, tools) => {
    const { loop, inbox, answers } = tools;
    const id = job.ids[0]!;
    const b = readerButton(loop.env.doc, button);
    if (!b) return loop.over(refused(job));
    const wait = early(id, button, tools);
    if (wait > 0) return void loop.env.after(wait, () => loop.settle());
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
