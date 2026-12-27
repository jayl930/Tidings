/**
 * From one conversation straight to the next: a change by id (byId.ts) that is
 * asked for while Gmail is behind our list for the one before. It does not
 * come back to its list in between: that is waited for 0.3s each time, and all
 * the while a picture stands over the email the user reads.
 *
 * Only where no row is to be had for the change. One that has a row on the
 * first page, or is about to, is made in that, at the list.
 *
 * Gmail is not sent on before it has answered the change before, nor sooner
 * than away.ts says, nor once it has left that conversation by itself. And its
 * notice for that one may come later than the answer (a label shows at once):
 * nothing is pressed before that (`unheard`, byId.ts), so that the Undo in it
 * is not taken for the next one's.
 */
import type { ThreadId } from '../../core/types';
import type { Away } from '../away';
import { sentTo } from '../peek';
import { changeOf } from './changes';
import type { Act, Tools } from './way';

/** Gmail is sent on for this one, if it can be. True: not yet, but in a moment, and it is not to come back before that. */
export function straightOn(job: Act, rowed: (id: ThreadId) => boolean, tools: Pick<Tools, 'loop' | 'inbox'> & { behind: Pick<Away, 'onTo' | 'soonOn'> }): boolean {
  const [id] = job.ids;
  const change = changeOf(job.op);
  if (job.trip || job.among || job.sent || job.due !== undefined || job.ids.length !== 1 || !change?.reader || (change.row && rowed(id!))) return false;
  const to = sentTo(id!, tools.inbox);
  if (!to) return false;
  job.trip = tools.behind.onTo(to.at, job, to);
  if (!job.trip) return tools.behind.soonOn();
  job.straight = true;
  tools.loop.unlimit();
  return false;
}
