/**
 * What the user changes with Gmail itself, next to our keys: its buttons,
 * its menus, its own keys, and the Undo in its notice. Each such change is a
 * command like one of ours, that Gmail was told by the user's own hand. So
 * our list and the counts follow at once, the next change to that mail waits
 * for Gmail's word on it, and z finds it in its place among the others.
 *
 * The rule for z: it takes back the newest change, whoever made it, and each
 * z is about exactly one.
 * - One that is a change of ours too (archived, deleted, marked, starred, a
 *   label) is taken back as ours are: by Gmail's own Undo while that is on
 *   offer for it, and else by the opposite change, by id.
 * - One that is none (`only`: snoozed, muted, moved, reported as spam) is
 *   taken back by Gmail's own Undo and by nothing else. "Move to inbox" is
 *   not the opposite of it: a label it was given would stay, and a sender
 *   reported as spam would stay reported. Nor has a change of mail an opposite
 *   that is not known by name (OTHER: a category, important or not, a label
 *   only some of the mail had).
 * - Where Gmail's Undo for it is gone (its notice is over, something else was
 *   told Gmail since), z changes nothing. The user is told so, and the change
 *   is off the list: the next z is about the one before it. That surprises
 *   nobody: they were told in words that this one stays, and two z's stand for
 *   the two newest changes. (Gmail's own z does nothing then, however often it
 *   is pressed.)
 * - But one of which it was never known what mail it is about (`unnamed`: a
 *   draft discarded, a message sent, a filter made) is for z only while Gmail's
 *   Undo for it is on offer. After that z goes on to the change before it.
 *   Nothing in our list was ever changed by it, so whoever presses z then means
 *   the mail that went before. (That z was spent on the draft, and the mail
 *   stayed archived: live round 26.) OTHER is none of these: it did change mail,
 *   and z brought back older mail over it, without a word.
 * - What one press made (`step`: Apply in the label menu) is one change. Where
 *   a part of it is `only`, the rest is taken back all the same, and the user
 *   is told that it is not all.
 */
import type { Commands } from './commands';
import type { Mail } from './mail';
import type { Command, Op, ThreadId } from './types';

/** A change of the user's own, as Gmail's side tells it (port.ts says what each means). */
export interface Theirs {
  cmd: number;
  op: Op;
  ids: readonly ThreadId[];
  only?: true;
  takes?: number;
  stamp?: number;
  step?: number;
}

/** What Gmail does with mail that no command of ours stands for, as our list shows it: the mail leaves the inbox. */
export const AWAY: Op = { type: 'archive' };
/** A change of mail that has no name here, and shows nowhere in our list. Told with no mail: the ticks and the cursor are to stay as well. */
export const OTHER: Op = { type: 'other' };

/** What this has of the queue. */
type Queue = Pick<Commands, 'get' | 'enter' | 'known' | 'forget' | 'lastTold' | 'overtaken' | 'returned'>;

/**
 * It joins the commands, as told. Of its mail only that counts which it
 * changes, as far as is known here: taking it back is about nothing else.
 */
export function adopt(cs: Queue, mail: Mail, t: Theirs): Command {
  cs.overtaken(t.op, t.ids);
  const of = t.takes === undefined ? undefined : cs.get(t.takes);
  if (of) return undone(cs, of, t);
  const ids = t.ids.filter((id) => mail.changes(id, t.op));
  // (Mail that is not known here, or is so already: no change of ours would put back what Gmail did to it.)
  const only = t.only || !ids.length;
  const was = cs.get(t.cmd);
  const out = only ? ids.filter((id) => !mail.believed(id)!.inbox) : [];
  const unnamed = !t.ids.length && t.op.type !== 'other';
  const step = t.step === undefined ? {} : { step: t.step };
  if (!was) return cs.enter(t.op, ids, { hand: t.cmd, ...step, ...(only ? { only } : {}), ...(unnamed ? { unnamed } : {}), ...(out.length ? { out } : {}) }, t.stamp);
  // Its notice was there before it was known which mail it is about.
  if (!unnamed) delete was.unnamed;
  if (was.ids.length || !ids.length) return was;
  was.op = t.op;
  was.ids = ids;
  if (!only) delete was.only;
  return cs.known(was);
}

/** The user pressed Gmail's own Undo for this change: it is taken back as by z, and Gmail has been told. */
function undone(cs: Queue, of: Command, t: Theirs): Command {
  // (Of a command that goes in parts Gmail's Undo is for the last one it was told. The others stay, and so does z for them.)
  const ids = of.ids.filter((id) => t.ids.includes(id));
  const whole = ids.length === of.ids.length;
  // (A label some of it had already stays on that: Gmail's Undo gives each the labels it had. Told to put it on in the
  // moment in which their Undo of the change before had put it on again, Gmail gives an Undo for that that changes nothing.)
  const keeps = (id: ThreadId): boolean => of.op.type === 'label' && !!of.already?.includes(id);
  // (What it does is Gmail's side to say: mail that was thought to be in Trash as it was brought back, and was not, does not go there.)
  const back = cs.enter(t.op, cs.returned(of, ids).filter((id) => !keeps(id)), { hand: t.cmd, undoes: of.id });
  if (whole) {
    of.undoneBy = back.id;
    cs.forget(of);
  } else of.ids = of.ids.filter((id) => !ids.includes(id));
  return back;
}
