/**
 * A change is taken back with the Undo Gmail's notice offers for it: only
 * the one offer that was seen to come for that command. (An offer is known
 * only while it is on show and nothing else was told Gmail since:
 * `hear`, at this very look, and `tell`, both in ../answers.ts.) Asked for
 * before Gmail's notice for that command is up, it is waited for, for as
 * long as that notice may still come. A change the user made with Gmail
 * itself is taken back the same way, by the number it has here.
 */
import { inverse } from '../../core/ops';
import type { Where } from '../dom';
import { tap } from '../press';
import { refused, type Tools } from './way';

/** The command `of` is to be taken back, as the command `cmd`. (Below zero, `of` is a change the user made with Gmail itself.) */
export interface Undo {
  type: 'undo';
  cmd: number;
  of: number;
  /** The user has asked for an email: Gmail's notice is waited for no longer than this. */
  due?: number;
}

/** The request is taken one step further, as things stand at this look. */
export function undoing(job: Undo, w: Where, { loop, inbox, ticks, answers }: Tools): void {
  if (w.at === 'behind') return loop.over(refused(job));
  const o = answers.offered();
  if (!o || o.cmd !== job.of) {
    // Gmail's notice for that change may still be on its way, and its Undo with it (z is often pressed before
    // the notice is up): it is waited for. Once the time for it is up the change is no longer among those
    // told, and that is looked at here again. Where the user takes Gmail meanwhile is told as ever.
    if (answers.expects(job.of) && !(job.due !== undefined && loop.env.now() >= job.due)) return loop.track(w);
    return loop.over(refused(job));
  }
  tap(o.link);
  // (Rows that were ticked for the change can come back ticked.)
  if (o.ids.length > 1) ticks.owe(o.ids);
  const back = inverse(o.op);
  if (back.type === 'inbox') inbox.comingBack(o.ids);
  if (back.type === 'star') inbox.starred(o.ids, back.on);
  // (What is none of our changes it puts back to where it was before that, and where that was only the mail itself can tell.)
  answers.tell(job.cmd, back, o.ids, true, o.only ? { unsaid: true } : {});
}
