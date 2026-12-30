/**
 * A change to mail is made: Gmail is told of it with its own buttons, to
 * the conversations that are at hand (rows of the list on show, or the
 * email in the reader), or to one that is not, found by its id (byId.ts),
 * or to many that are not, in the list of a search (gather.ts).
 * What this decides is when, and where: which of the change's ways it is
 * made by (changes.ts) goes by what Gmail has on show.
 *
 * What it goes by, looked up on real Gmail:
 * - A change is made with Gmail's own buttons: the ones each row of its
 *   list carries (a click alone), or, for the email its reader has up,
 *   the reader's toolbar (the mouse going down and up) (live 2026-12-23).
 * - While Gmail's reader is up, a click on a row's own button in the list
 *   Gmail keeps does nothing (live 2026-12-24). Rows are ticked, and their
 *   buttons pressed, only in the list that is on show.
 */
import { isNoop } from '../../core/ops';
import { readRows, systemNames, type Where } from '../dom';
import { BACK_MS, START_MS } from '../loop';
import { byId } from './byId';
import { changeOf, inTheReader } from './changes';
import { gather } from './gather';
import { onPage } from './page';
import { notInReader, putOff, refused, type Act, type Tools } from './way';

/**
 * The user has asked for an email, and Gmail was not told of the change yet:
 * so long it still can be, ms. Most take less from here: the notice of the
 * change before is up 0.03-0.12s after its press, and Gmail's list is back in
 * 0.1-0.2s. Told now, the change does not have to wait for the reading to end.
 */
export const GRACE_MS = 200;
/** How long this request still has then. None where it takes a way behind our list: that is given up at once, wherever Gmail is on it. */
export const grace = (job: { type: 'undo' } | Act): number => (job.type === 'act' && (job.among || job.part || job.trip) ? 0 : GRACE_MS);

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
  const change = changeOf(job.op);
  job.hurried ||= job.due !== undefined && loop.env.now() >= job.due;
  // It is being made behind our list.
  if (job.trip && change) return (job.part ? onPage : job.among ? gather : byId)(job, w, change, tools);
  // (Many that would go by way of a search wait like that also for an email the user is at: nothing was tried.)
  const wait = (): void => putOff(job, change, tools);
  if ((job.hurried && (job.among || job.part || w.at === 'none')) || (job.due !== undefined && w.at === 'behind')) return wait();
  const refuse = (): void => loop.over(refused(job));
  const [id] = job.ids;
  // (Several are rows of the list, whichever email is up.)
  const several = job.ids.length > 1;
  const there = change && inTheReader(job.op) && !tools.inRow.has(job.cmd) ? change.reader : null;
  // (An email of Gmail's reader that is not the one to change, or has no way there for it.)
  const other = w.at === 'reader' && (several || w.id !== id || !there);
  // (The user has sent Gmail on to another email, and the one that is up is on its way out. That other one is waited for.)
  const out = w.at === 'reader' && loop.outgoing(w);
  if (out && loop.coming(w) === 'yes') return loop.track(w);
  // (One the user went to just now, by one of Gmail's own ways: it stays on show, and the change waits.)
  if (other && w.id !== loop.shown() && !job.sent) {
    loop.track(w);
    // (Gmail refused nothing. Taken for that, the second email the user went to in the middle of it was the end of the
    // change. But where a star was pressed Gmail may have taken it: that was a try, and told anew the email says so.)
    return job.pressed ? refuse() : wait();
  }
  if (answers.unheard()) return job.hurried ? wait() : loop.track(w);
  if (job.part && change && w.at === 'list') return onPage(job, w, change, tools);
  if (w.at === 'away') {
    // Gmail shows something else, and is left there: it is told when the inbox is back.
    if (loop.late() || !loop.limited()) loop.limit(START_MS);
    loop.sleep();
    return;
  }
  if (w.at === 'none' || w.at === 'behind') {
    // (On the way out of an email that this did not send Gmail out of: the user went back.)
    if (!job.sent) loop.track(w);
    if (loop.late()) refuse();
    return;
  }
  if (!change || id === undefined) return refuse();
  if (w.at === 'reader') {
    if (other || !there) {
      // An email is still up in Gmail's reader that nobody is reading any more (or this would not be asked): the
      // row is in the list. (So it is where the change is to that very email, and has no way in the reader.)
      if (loop.late()) return refuse();
      if (job.hurried) return wait();
      if (job.sent) return;
      job.sent = true;
      loop.limit(BACK_MS);
      return loop.env.go('us', 'inbox');
    }
    // (It does not come, and what Gmail's buttons are about is not known all the same.)
    if (out) return notInReader(job, tools);
    return there(job, w.view, change, tools);
  }
  if (loop.shown() !== null) {
    // Gmail's reader was left for the list. Sent there for this change: said as it is, not as the user's doing.
    if (job.sent) {
      loop.freshen();
      loop.moved(null);
    } else loop.track(w);
  }
  if (job.among) return gather(job, w, change, tools);
  // (Its way behind our list is not begun where an email is asked for.)
  const row = change.row && readRows(w.view, systemNames(loop.env.doc)).find((r) => r.id === id);
  // (Nor does a row help that still says the change is made, though the core has asked for it again since: row.ts.)
  if (!several && (!row || (tools.saidSo.has(job.cmd) && isNoop(job.op, row.facts)))) return byId(job, w, change, tools);
  const way = several ? change.several : change.row;
  return way ? way(job, w.view, change, tools) : refuse();
}
