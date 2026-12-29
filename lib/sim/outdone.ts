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

/** The z for `c` is about this mail, and Gmail has it as that asks (`f`). */
function asBefore(commands: Pick<Commands, 'get'>, c: Command, id: ThreadId, f: Facts): Command | null {
  const z = c.undoneBy === undefined ? undefined : commands.get(c.undoneBy);
  return z && z.ids.includes(id) && isNoop(z.op, f) ? z : null;
}

/**
 * The user has taken `c` back, that is not over yet, and Gmail has this mail as
 * their z asks (`f`): it was opened behind our list since Gmail made `c` for
 * it. A change that goes in parts is called done with its last part, and says
 * nothing of this one then. (Seed 3529 of lib/fakepage. Whether Gmail made it
 * for this mail is for whoever asks to know.)
 */
export function takenBack(commands: Pick<Commands, 'get'>, c: Command, id: ThreadId, f: Facts): boolean {
  const z = asBefore(commands, c, id, f);
  return !!z && c.op.type === 'read' && !c.op.on && z.state !== 'failed' && z.state !== 'cancelled';
}

/**
 * Gmail has made the z for `c` already (`did`: this command changed this
 * mail), and the mail is as that asks. It can only have changed what `c` had
 * done, and one look can show both to be over. (Seed 9029: read with Gmail's
 * own button, and z before any row had shown it.)
 */
export function undoneSince(commands: Pick<Commands, 'get'>, c: Command, id: ThreadId, f: Facts, did: (cmd: number, id: ThreadId) => boolean): boolean {
  const z = asBefore(commands, c, id, f);
  return !!z && did(z.id, id);
}

/**
 * Which mail was as its command asks in the moment the core took that for
 * made (`proven`). A change that goes in parts is called done with the last of
 * them, and what became of this one since, by the user's own hand or by
 * Gmail's, says nothing against it. (Seeds 20017 and 20024. One that was not
 * so in that moment is held against it as ever.)
 */
export class Stood {
  private seen = new Map<string, boolean>();

  /** At every change in the core. `is`: Gmail has this mail as the command asks. */
  look(c: Command, is: (id: ThreadId) => boolean): void {
    for (const id of c.proven) {
      const key = `${c.id} ${id}`;
      if (!this.seen.has(key)) this.seen.set(key, is(id));
    }
  }

  has(c: Command, id: ThreadId): boolean {
    return this.seen.get(`${c.id} ${id}`) === true;
  }
}
