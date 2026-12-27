/**
 * For random use (randomRun.ts): a "mark as unread" that Gmail was told and
 * did not answer, a later "mark as read" of the user's to the same mail, and
 * that mail opened behind our list in between. Gmail has it as read by then,
 * whatever it made of the first one, and nothing will ever show that. So the
 * second does not wait for it (Commands.next), and the first is over with it
 * (Commands.mend). The mail is as the later key says, and that is what the
 * user asked for: it says nothing against the first. (Seed "1,paged" with
 * the times moved a little: marked as unread with Gmail's own button, deleted
 * and brought back by its id, then marked as read with our key.)
 */
import type { Commands } from '../core/commands';
import { aspect, isNoop } from '../core/ops';
import type { Command, Facts, ThreadId } from '../core/types';

/** A later one of the user's is done, is about the same thing, and is how Gmail has this mail (`f`). Only for a "mark as unread": nothing but opening the mail makes what became of a change unknown for good. */
export function outdone(commands: Pick<Commands, 'get'>, c: Command, id: ThreadId, f: Facts): boolean {
  if (c.op.type !== 'read' || c.op.on) return false;
  for (let n = c.id + 1, x = commands.get(n); x; x = commands.get(++n)) if (x.state === 'done' && !x.mends && x.ids.includes(id) && aspect(x.op) === 'read' && isNoop(x.op, f)) return true;
  return false;
}
