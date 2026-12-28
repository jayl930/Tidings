/**
 * One conversation, found by its id wherever it is: Gmail has it up behind
 * our list (away.ts), and its head says where it is and which labels it
 * has. A look at one ends with that (`looking`), and a change to one by its
 * id begins with it (act/byId.ts). The email being read is up already: a
 * look at that one goes by the head on show, and Gmail stays where it is.
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - '#all/<its long id>' shows a conversation in Gmail's reader wherever it
 *   is: in the inbox, archived, in Trash. It is up 0.5s after the address
 *   was set the first time, then 0.1s (1.1s at most).
 * - For an id it does not know Gmail goes to '#all' at once, without a word.
 * - Where the conversation is only the chips in its head tell. They were
 *   seen to be behind at times. So they decide only what nothing else tells
 *   (`seenIn`): were they always believed, mail that was archived a moment
 *   ago would be back in the inbox on our screen.
 * - In a tab that was opened on an email Gmail draws the chips late, up to 2.4s
 *   after the email (live rounds 18, 19 and 22). Mail in Trash then looks like
 *   mail that was archived, for that is what no chip at all says. So where only
 *   the chips tell, none at all is believed once Gmail was seen to draw any in
 *   this tab, or they had time to come (CHIPS_MS). Believed at once, mail to be
 *   taken back out of Trash was left there, and mail deleted elsewhere could be
 *   brought back. (That they come with every email after the first that has
 *   them is taken to be so, not looked up.)
 * - Gmail marks what it has up as read, at once or a little later. That is
 *   said the moment it is up ('peeked'), whatever comes of it after that.
 *
 * There is a view '#trash/<id>' as well. It has a button that deletes mail
 * for good: Gmail is never sent there.
 */
import { applyOp } from '../core/ops';
import type { Facts, ListKey, ThreadId } from '../core/types';
import type { Answers } from './answers';
import type { Away, Trip } from './away';
import { emailIn, headOf, mainView, subjectIn, type Where } from './dom';
import type { Inbox } from './inbox';
import { BACK_MS, START_MS, type Reader, type Turn, type Upkeep } from './loop';
import { longId } from './token';

/** What a request for one conversation by its id keeps of how far it is. `sent`: Gmail was sent to its list for it first. */
export interface ById {
  sent: boolean;
  /** The way out to it and back, once Gmail is on it. */
  trip: Trip | null;
}

/** A look at one conversation, asked for as this list with this stamp. */
export interface Look extends ById {
  type: 'look';
  id: ThreadId;
  list: ListKey;
  stamp: number;
  /** Something else is waited for: it ends as soon as it can. */
  hurried: boolean;
  /** Since when it is up. */
  up?: number;
}

/** So long after a conversation came up it may have chips yet that Gmail has not drawn, ms. */
export const CHIPS_MS = 3_000;

/** What it takes to have one up. */
export interface Peeking {
  loop: Turn & Reader & Pick<Upkeep, 'freshen'>;
  inbox: Pick<Inbox, 'row' | 'has' | 'knownSince'>;
  answers: Pick<Answers, 'since'>;
  behind: Pick<Away, 'go' | 'back' | 'backAfter' | 'box'>;
}

/** The number of the last message of the conversation in this view, in the form a row has it. Null: it does not say. (That its messages carry it is not looked up on real Gmail yet: nothing is done by it but to leave mail alone that got another message.) */
export const lastIn = (view: HTMLElement | null): string | null => [...(view?.querySelectorAll('[data-legacy-message-id]') ?? [])].at(-1)?.getAttribute('data-legacy-message-id') || null;

/** The same of the email that is up in Gmail's reader. Null: another one is, or none. */
export function lastUp(doc: Document, id: ThreadId): string | null {
  const view = mainView(doc);
  return view && emailIn(view) === id ? lastIn(view) : null;
}

/** The head of the email in this view says something of where it is, or of a label. */
const hasChips = (view: HTMLElement): boolean => !!view.querySelector('h2.hP')?.parentElement?.querySelector('.hN[data-name]');

/** The pages of tabs whose Gmail draws its chips by now. */
const draws = new WeakSet<Document>();
/** At each look, with the view that is on show. */
export function noteChips(view: HTMLElement | null): void {
  if (view && !draws.has(view.ownerDocument) && hasChips(view)) draws.add(view.ownerDocument);
}

/** What Gmail makes of '#all/<id>' by itself. */
const ALL = /^all(\/|$)/;

/** The look is taken one step further, as things stand at this look at Gmail. No row: it could not be looked at. */
export function looking(job: Look, w: Where, tools: Peeking): void {
  const { loop, behind } = tools;
  const over = (rows: Facts[]): void => loop.over({ type: 'rows', list: job.list, stamp: job.stamp, rows, complete: false, asked: true });
  // (The email being read is up already: Gmail goes nowhere for a look at it.)
  if (!job.trip && w.at === 'reader' && w.id === job.id && loop.shown() === job.id) return over([seenIn(w.view, job.id, tools, true)]);
  if (!job.trip) {
    // (Hurried, it is not begun any more.)
    const there = !job.hurried && atList(job, w, loop);
    if (!there) return there === false || loop.late() ? over([]) : undefined;
  }
  const view = bringUp(job, job.id, tools);
  // (With Gmail on its way there it is over, unless the conversation has come up.)
  if (!view && !(view === null && job.hurried)) return view === false ? over([]) : undefined;
  if (view && job.up === undefined) {
    job.up = loop.env.now();
    loop.say({ type: 'peeked', id: job.id });
  }
  // (Hurried meanwhile it could not be looked at, and is once more.)
  const bare = !!view && !tools.inbox.row(job.id) && !hasChips(view) && !draws.has(loop.env.doc) && loop.env.now() - job.up! < CHIPS_MS;
  if (bare && !job.hurried) return;
  if (view && !bare) draws.add(loop.env.doc);
  over(view && !bare ? [seenIn(view, job.id, tools)] : []);
  // (In the next look, no sooner: what is asked for next may be this very email.)
  behind.backAfter(job.trip!, () => false);
}

/**
 * The first page of Gmail's inbox is on show: it can be sent out from
 * there. Where it is not (an email nobody is reading any more is still up,
 * a further page), Gmail is brought there first. Where the user has it at
 * something else it is left there. Null: it is not there yet. False: it is
 * not going to be, for the user has an email up that they went to just now.
 */
export function atList(job: ById, w: Where, loop: Peeking['loop']): boolean | null {
  if (w.at === 'away') {
    if (loop.late() || !loop.limited()) loop.limit(START_MS);
    loop.sleep();
    return null;
  }
  if (w.at === 'none' || w.at === 'behind') {
    if (!job.sent) loop.track(w);
    return null;
  }
  // By one of Gmail's own ways, that is: nobody was told of it yet. It stays on show, and is told. (One on its way out,
  // under the address of another, is not: that other one is waited for. Unless it does not come, see visits.ts.)
  if (w.at === 'reader' && w.id !== loop.shown() && !job.sent && loop.coming(w) !== 'never') {
    loop.track(w);
    return loop.shown() === w.id ? false : null;
  }
  if (w.at === 'list' && w.page === 1) {
    // Gmail's reader was left for the list. Sent there for this: said as it is, not as the user's doing.
    if (loop.shown() !== null && job.sent) {
      loop.freshen();
      loop.moved(null);
    } else loop.track(w);
    return true;
  }
  if (!job.sent) {
    job.sent = true;
    loop.limit(BACK_MS);
    loop.env.go('inbox');
  }
  return null;
}

/** Where Gmail is sent for this conversation: by the id Gmail itself writes there, or the row's short one where nothing can be worked out from the id. */
export function sentTo(id: ThreadId, inbox: Pick<Inbox, 'row'>): { at: string; makes: RegExp } | null {
  const name = longId(id) ?? inbox.row(id)?.legacy;
  return name ? { at: 'all/' + name, makes: ALL } : null;
}

/** The conversation is brought up behind our list: the view it is in, once it is there. Null: it is on its way. False: it did not come up, or is up no more, and Gmail is on its way back. */
export function bringUp(job: ById, id: ThreadId, { loop, inbox, behind }: Peeking): HTMLElement | null | false {
  const { trip } = job;
  if (!trip) {
    const to = sentTo(id, inbox);
    if (!to) return false;
    // (Not while the user is in Gmail's search box: searchBox.ts.)
    if (behind.box.isBusy()) return loop.limit(START_MS), null;
    loop.unlimit();
    job.trip = behind.go(to.at, job, to);
    return null;
  }
  if (trip.left || trip.late || trip.over) {
    behind.back(trip);
    return false;
  }
  return trip.view && emailIn(trip.view) === id ? trip.view : null;
}

/**
 * The conversation that is up, as a row would have it: as its row was when
 * it was last read, with what Gmail has answered since that it did to it.
 * Where it is and which labels it has its chips say, wherever that is not
 * known: Gmail was told of a change to just that and never answered it, it
 * left the inbox and nothing says where to, or it never had a row here.
 * (What Gmail did not answer, the inbox has where all of it was read since:
 * mail that is not in it was archived as Gmail was told. Or deleted, where
 * its chips have it in the inbox still, and are behind. Where they name
 * neither that nor Trash, it had left the inbox before, and that it is not
 * there says nothing: Gmail did not take the press.)
 * `reading`: it is the email being read. Its head was drawn after its row, and
 * Gmail draws a label there as soon as it is put on.
 */
export function seenIn(view: HTMLElement, id: ThreadId, { inbox, answers }: Peeking, reading = false): Facts {
  const head = headOf(view)!;
  const row = inbox.row(id)?.facts;
  if (!row) return { id, unread: false, starred: false, star: null, important: null, attachment: false, labelColors: {}, senders: [], subject: subjectIn(view), ...head };
  const there = inbox.has(id);
  let is: Facts = { ...row, inbox: there ?? head.inbox, trash: !there && head.trash, ...(reading && { labels: head.labels }) };
  for (const { op, said, at } of answers.since(id)) {
    const moves = op.type !== 'label' && op.type !== 'read' && op.type !== 'star';
    const read = there !== null && inbox.knownSince(id) > at;
    // (Brought back, and out again since with nobody here having heard why: all of the inbox was read after it, and has it no more.)
    if (op.type === 'inbox' && read && !there) continue;
    if (said || (op.type === 'trash' && read && !there && head.inbox)) is = applyOp(op, is);
    // (Its row, read since, says it all.)
    else if (read && (there || moves)) continue;
    else if (op.type === 'label') is = applyOp({ ...op, on: head.labels.includes(op.label) }, is);
    else if (moves) is = { ...is, inbox: head.inbox, trash: head.trash };
  }
  return is;
}
