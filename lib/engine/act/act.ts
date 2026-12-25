/**
 * A change to mail is made: Gmail is told of it with its own buttons, to
 * the conversations that are at hand (rows of the list on show, or the
 * email in the reader). What this decides is when, and where: which of the
 * change's ways it is made by (changes.ts) goes by what Gmail has on show.
 *
 * What it goes by, looked up on real Gmail:
 * - A change is made with Gmail's own buttons: the ones each row of its
 *   list carries (a click alone), or, for the email its reader has up,
 *   the reader's toolbar (the mouse going down and up) (live 2026-12-23).
 * - While Gmail's reader is up, a click on a row's own button in the list
 *   Gmail keeps does nothing (live 2026-12-24). Rows are ticked, and their
 *   buttons pressed, only in the list that is on show.
 *
 * For now a change is made only to conversations that are at hand: rows of
 * the list on show, or the email in the reader. A conversation on a page
 * Gmail does not have on show, and one that left the inbox, come next:
 * until then those requests are answered "could not".
 */
import type { Where } from '../dom';
import { BACK_MS, START_MS } from '../loop';
import { changeOf } from './changes';
import { refused, type Act, type Tools } from './way';

/**
 * The request is taken one step further, as things stand at this look.
 *
 * Nothing is pressed while Gmail's notice for the change before is still
 * to come: were two on their way at once, there would be no telling which
 * change the Undo that comes is for. The wait ends in the very look that
 * finds the notice up, or when its time is over (the change before is
 * then no longer among those told). Where the user takes Gmail meanwhile
 * is told as ever.
 */
export function acting(job: Act, w: Where, tools: Tools): void {
  const { loop, answers } = tools;
  if (answers.unheard()) return loop.track(w);
  const refuse = (): void => loop.over(refused(job));
  if (w.at === 'away') {
    // Gmail shows something else, and is left there: it is told when the inbox is back.
    if (loop.late() || !loop.limited()) loop.limit(START_MS);
    loop.sleep();
    return;
  }
  if (w.at === 'none') {
    // (On the way out of an email that this did not send Gmail out of: the user went back.)
    if (!job.sent) loop.track(w);
    if (loop.late()) refuse();
    return;
  }
  const change = changeOf(job.op);
  const [id] = job.ids;
  if (!change || id === undefined) return refuse();
  // (Several are rows of the list, whichever email is up.)
  const several = job.ids.length > 1;
  if (w.at === 'reader') {
    if (several || w.id !== id) {
      // (One the user went to just now, by one of Gmail's own ways: it stays on show, and the change waits.)
      if (w.id !== loop.shown() && !job.sent) {
        loop.track(w);
        return refuse();
      }
      // An email is still up in Gmail's reader that nobody is reading any more (or this would not be asked): the
      // row is in the list.
      if (loop.late()) return refuse();
      if (job.sent) return;
      job.sent = true;
      loop.limit(BACK_MS);
      return loop.env.go('inbox');
    }
    return change.reader ? change.reader(job, w.view, change, tools) : refuse();
  }
  if (loop.shown() !== null) {
    // Gmail's reader was left for the list. Sent there for this change: said as it is, not as the user's doing.
    if (job.sent) {
      loop.freshen();
      loop.moved(null);
    } else loop.track(w);
  }
  const way = several ? change.several : change.row;
  return way ? way(job, w.view, change, tools) : refuse();
}
