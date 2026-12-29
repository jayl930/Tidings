/**
 * A change to one conversation that has no row in Gmail's list (it was
 * archived or deleted, or stands on a further page): Gmail has it up behind
 * our list, found by its id (../peek.ts), and the change is made there the
 * way it is made to the email in Gmail's reader (the table's `reader`).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - Under '#all/<id>' the reader has Archive, Delete, Mark as unread and
 *   Move to Inbox, wherever the conversation is. That last one is nowhere
 *   else.
 * - Gmail's notice, with its Undo, comes 0.03-0.12s after the press, and
 *   Gmail then goes on to '#all' by itself: with Move to Inbox in the same
 *   frame, with Mark as unread 0.13s later. Told to come back 0.02s after the
 *   notice, it never had the list of all mail on show, and the row stood at
 *   its place 0.18-0.2s after the press. (How soon it can be told so is said
 *   in ../away.ts.)
 * - The "Inbox" chip never follows. Nobody waits for it.
 * - A second change can be made there only in the same step as the first:
 *   0.03s later Gmail does not take it any more. So each has a way out of
 *   its own, or is made in the row once that is back. But for mail that is
 *   brought back and was unread: pair.ts.
 * - "Mark as read" is not there, and need not be: what Gmail has up is read,
 *   also where it is left in the very step in which it came up (18 of 18,
 *   2026-12-25). So it is done then, and Gmail comes back at once. Taken back
 *   (z) it is "Mark as unread" by the id, pressed in the step in which the
 *   conversation comes up, unless it was unread (reader.ts).
 *
 * Gmail stays there until it has answered the change, or the time for that
 * is up: its notice, or that it went on by itself, or whatever else shows
 * it (a change may have no notice). Then it comes back. (Unless the user
 * has asked for an email by then: ../away.ts says what comes of that.)
 *
 * And where the user asks for one before Gmail was told of the change, the
 * trip is given up wherever it is, and the change is asked for again later.
 *
 * The same where the user takes Gmail somewhere else before that, by its menu, a
 * link or the browser's Back. Gmail refused nothing then. Taken for a refusal
 * the change was given up the second time, and the user, who only went about
 * quickly, was told that it could not be made. It ends with them: only what a
 * hand of theirs broke off is as new (`taken`). Where Gmail went off by itself
 * that is a try, for that may go on for ever.
 *
 * Not looked up: whether Move to Inbox takes a conversation out of Trash
 * there. The button is there, and it is taken to.
 */
import { byId as idList } from '../../core/types';
import type { Told } from '../answers';
import { readerButton, type Where } from '../dom';
import { atList, bringUp, seenIn } from '../peek';
import { isFurther } from './further';
import { holds, mayJoin, pressAlso } from './pair';
import { byItself } from './reader';
import { later, putOff, refused, type Act, type Change, type Tools } from './way';

/** How long a row that is on its way back into Gmail's list is waited for (0.2s), before its conversation is looked for by its id. */
export const ROW_MS = 700;
/** How long the toolbar over an email that came up gets to have its buttons. */
export const BAR_MS = 1_000;

/** Since when a change waits: for the row, on its way out, then for the toolbar. And whether the conversation was in Trash as it came up. */
const since = new WeakMap<Act, { row?: number; out?: number; up?: number; trash?: boolean }>();

/** The change is taken one step further, as things stand at this look. */
export function byId(job: Act, w: Where, change: Change, tools: Tools): void {
  const { loop, inbox, answers, behind } = tools;
  const id = job.ids[0]!;
  const now = loop.env.now();
  const refuse = (): void => loop.over(refused(job));
  // (Nothing known here makes it to an email that is up.)
  if (!change.reader) return refuse();
  if (job.due !== undefined) {
    // (In the next look, no sooner: that email can take Gmail from there.)
    if (job.trip) behind.backAfter(job.trip, () => false);
    return putOff(job, change, tools);
  }
  const at = since.get(job) ?? {};
  since.set(job, at);
  if (!job.trip) {
    if (!atList(job, w, loop)) return loop.late() ? refuse() : undefined;
    // (Move to Inbox has no row to wait for: it is what brings one back. And none comes that stands on a further page.)
    const comes = w.at === 'list' && !isFurther(w.view, tools.last(id));
    if (change.row && inbox.isBehind(id) && comes && now - (at.row ??= now) < ROW_MS) return;
  }
  if (!job.trip || at.out === undefined) at.out = now;
  // (A star may have been pressed there by then.)
  const left = !!job.trip?.left && !job.trip.late && !job.pressed;
  const view = bringUp(job, id, tools);
  if (view === false && !left && !job.pressed && job.trip?.over && !job.trip.late && tools.taken(at.out)) return loop.over(later(job));
  if (!view) return view === false ? loop.over({ type: 'refused', cmd: job.cmd, ...(left && { left }) }) : undefined;
  if (at.up === undefined) {
    at.up = now;
    // Gmail has it as read from here on, whatever comes of the change. What it shows of itself is from before that.
    loop.say({ type: 'peeked', id });
    const is = seenIn(view, id, tools);
    at.trash = !!is.trash;
    loop.say({ type: 'rows', list: idList([id]), stamp: job.stamp, rows: [is], complete: false, asked: false });
    if (mayJoin(job)) return void loop.settle();
  }
  const trip = job.trip!;
  const back = (): void => {
    behind.back(trip);
    refuse();
  };
  // (Where nothing is pressed no toolbar is waited for. Else: Move to Inbox is there for every conversation, and with it the toolbar is as it is going to be.)
  if (change.reader !== byItself && !readerButton(loop.env.doc, 'inbox')) return now - at.up < BAR_MS ? undefined : back();
  // (Sent here right from the one before, whose notice may be on its way yet: act.ts says why that is waited for.)
  if (job.straight && !job.pressed && answers.unheard()) return;
  const wait = holds(job, now - at.up);
  if (wait > 0) return void loop.env.after(wait, () => loop.settle());
  const made: { told?: Told; also?: Told } = {};
  change.reader(job, view, change, {
    ...tools,
    loop: {
      ...loop,
      upSince: () => at.up!,
      // It cannot be made there either. (No row is left to try for it: that is all there is to say.)
      over: () => back(),
    },
    inRow: new Set(),
    answers: {
      // (Its Undo takes the mail back to where it was, whatever the key that asked for this took it out of.)
      tell: (cmd, op, ...more) => {
        const also = pressAlso(job, tools);
        made.told = answers.tell(cmd, op.type === 'inbox' ? { type: 'inbox', from: at.trash ? 'trash' : 'archive' } : op, ...more);
        made.also = also?.(made.told);
        return made.told;
      },
      // (That Gmail goes on from here by itself is for the trip to see.)
      part: () => {},
      unheard: () => answers.unheard(),
      expects: (cmd) => answers.expects(cmd),
      offered: () => answers.offered(),
      took: (t) => answers.took(t),
      waits: (t) => answers.waits(t),
      saw: (t, ids) => answers.saw(t, ids),
      since: (one) => answers.since(one),
      pair: (one, other) => answers.pair(one, other),
    },
  });
  const { told, also } = made;
  if (!told) return;
  if (job.op.type === 'inbox') inbox.comingBack(job.ids);
  const waits = (): boolean => {
    // (For a label or a star Gmail does not leave it: then it left for something the user pressed there themselves.)
    if (trip.left && change.parts) answers.took(told);
    return answers.waits(told) || (!!also && answers.waits(also));
  };
  behind.backAfter(trip, waits, change.parts);
}
