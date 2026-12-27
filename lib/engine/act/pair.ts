/**
 * Two changes to one conversation in one step: it is brought back into the
 * inbox, found by its id (byId.ts), and made unread again, which it was before
 * Gmail had it up for that. Each by itself was a way there and back of a second
 * or more, and with two such mails the picture over the open email stood for
 * 3 to 5s.
 *
 * What it goes by, looked up on real Gmail (2026-12-26): "Move to Inbox" and
 * then "Mark as unread", pressed in one step 50ms after the mail was up under
 * '#all/<id>': in the inbox and unread, on the server too, 2 of 2. The other
 * order was not looked up. A moment later than that Gmail takes no second
 * change there (byId.ts).
 *
 * So mail is not brought back in the very look in which it comes up, but in the
 * next, which follows at once: in between the core hears that Gmail has it up,
 * and asks for the other change where that is due. Then both wait until Gmail
 * takes "Mark as unread" (FRESH_MS, reader.ts). Else the first goes alone, and
 * no time was lost.
 */
import type { ThreadId } from '../../core/types';
import type { Told } from '../answers';
import { readerButton } from '../dom';
import { press } from '../press';
import { changeOf } from './changes';
import { FRESH_MS } from './reader';
import type { Act, Tools } from './way';

/** The changes whose conversation is up, and Gmail was not told yet. */
const up = new WeakSet<Act>();

/** This one's conversation has come up: another change to it can go along from now on, until Gmail is told. False: none can with this kind of change. */
export const mayJoin = (job: Act): boolean => job.op.type === 'inbox' && !!up.add(job);

/** Another change to that same conversation goes along with it. False: it does not. */
export function joins(job: Act | null, cmd: number, op: Act['op'], id: ThreadId): boolean {
  if (!job || !up.has(job) || job.also || job.due !== undefined || !job.trip || job.trip.over || job.trip.left || job.trip.late) return false;
  if (job.ids[0] !== id || op.type !== 'read' || op.on) return false;
  job.also = { cmd, op };
  return true;
}

/** How long it is not to be told yet, `since` its conversation came up, ms. */
export const holds = (job: Act, since: number): number => (job.also ? FRESH_MS - since : 0);

/** The button for the first has just been pressed: that for the other is, in the same step. What says that Gmail was told of it, once that was said of the first. Null: there is none. */
export function pressAlso(job: Act, { loop, answers }: Pick<Tools, 'loop' | 'answers'>): ((first: Told) => Told) | null {
  const { also } = job;
  const change = also && changeOf(also.op);
  const button = change && readerButton(loop.env.doc, 'unread');
  if (!button) return null;
  // (From here on it is no part of the request that is still to be answered.)
  delete job.also;
  press(button);
  return (first) => {
    const t = answers.tell(also.cmd, also.op, job.ids, false, change);
    answers.pair(first, t);
    return t;
  };
}
