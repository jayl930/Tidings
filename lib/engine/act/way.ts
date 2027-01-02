/**
 * The words the files of this folder share: a change to make (Act), a way
 * of making one with Gmail (Way), what is known of a kind of change
 * (Change), and what a way has to work with (Tools).
 */
import type { Picks, PortEvent } from '../../core/port';
import type { ListKey, Op, ThreadId } from '../../core/types';
import type { Answers, Shows } from '../answers';
import type { Away } from '../away';
import type { Asked, Inbox } from '../inbox';
import type { Reader, Turn, Upkeep } from '../loop';
import type { LabelMenu } from '../menu';
import type { ById } from '../peek';
import type { Ticks } from './ticks';
import type { Rests } from './turns';

/**
 * A change to make. `sent`: Gmail was sent to its list for it, away from an
 * email nobody is reading any more. `trip`: it is sent out for it, to the
 * one conversation by its id, or to the search that has them together
 * (`among`, gather.ts). `ticking`: rows of Gmail's list are being ticked
 * for it. `due`: the user has asked for an email, and it is up to this moment
 * that Gmail can still be told (`grace`, in act.ts). `hurried`: that is over.
 * It is given up where Gmail was not told yet. `pressed`: a star was
 * pressed for it, and what Gmail made of that has yet to show. `also`: what
 * makes the same conversation unread, right after it and in the same step
 * (pair.ts). `straight`: Gmail was sent to it right from the one before
 * (straight.ts). `part`: a page of a search is gone through, and what it picks
 * there are the `ids` (page.ts).
 */
export interface Act extends ById {
  type: 'act';
  cmd: number;
  op: Op;
  ids: ThreadId[];
  stamp: number;
  ticking: boolean;
  among?: ListKey;
  part?: { list: ListKey; page: number; picks: Picks; picked?: true };
  due?: number;
  hurried?: boolean;
  pressed?: boolean;
  also?: { cmd: number; op: Op };
  straight?: boolean;
}

/**
 * One way of making a change, in the view Gmail has on show (`view`). It
 * runs at every look until the request is over: it does what can be done
 * now, or refuses, or leaves it for the next look. The moment it has
 * pressed the button that makes the change, it says what Gmail was asked to
 * do with the rows (`inbox`), and then that Gmail was told (`answers.tell`,
 * which ends the request).
 */
export type Way = (job: Act, view: HTMLElement, change: Change, tools: Tools) => void;

/** What is known of one kind of change (the table is in changes.ts): its ways, what Gmail does of itself then, and how it shows that it was made (`Shows`). */
export interface Change extends Shows {
  /** How it is made to one conversation, whose row is in the list on show. */
  row: Way | null;
  /** How it is made to several at once, all of them rows of the list on show. */
  several: Way | null;
  /** How it is made to the email Gmail's reader has up: one that is being read, or one that was opened behind our list for it (byId.ts). */
  reader: Way | null;
  /** Gmail leaves its reader by itself when the email in it is changed this way. */
  parts: boolean;
  /** The conversation leaves the inbox's list for it: the row that still stands there tells nothing any more. */
  leaves: boolean;
}

/** What a change is made with: the parts of the engine, as far as that goes. */
export interface Tools {
  loop: Turn & Reader & Pick<Upkeep, 'freshen' | 'freshening'>;
  inbox: Asked & Pick<Inbox, 'row' | 'has' | 'knownSince'>;
  ticks: Pick<Ticks, 'exactly' | 'stand' | 'can' | 'owe' | 'standing' | 'stuck' | 'leaving'>;
  answers: Pick<Answers, 'tell' | 'unheard' | 'expects' | 'offered' | 'part' | 'took' | 'waits' | 'saw' | 'since' | 'pair'>;
  behind: Pick<Away, 'go' | 'further' | 'back' | 'backAfter' | 'box'>;
  menu: Pick<LabelMenu, 'open' | 'again' | 'close' | 'up' | 'taken' | 'soon'>;
  /** The changes (their commands) that could not be made in Gmail's reader: from then on their way is the row in the list. */
  inRow: Set<number>;
  /** The changes (their commands) whose row had no button for them, for it says that they are made (row.ts): asked for once more they go by the id. */
  saidSo: Set<number>;
  /** The changes (their commands) for which a star was taken off in the row of a conversation: that row may leave the list before it says so (star.ts). */
  offInRow: Set<number>;
  /** The stars that are left alone for a while (turns.ts). */
  rests: Rests;
  /** The last message of a conversation, as far as Gmail has shown it. */
  last(id: ThreadId): string | null;
  /** Gmail's own keys are known to be turned off (shortcuts.ts). */
  keysOff(): boolean;
  /** The user has taken Gmail somewhere themselves since then (strays.ts): what was on its way there is broken off, and Gmail refused nothing. */
  taken(since: number): boolean;
}

/** The answer that a change cannot be made: Gmail was not told. */
export const refused = (job: { cmd: number }): PortEvent => ({ type: 'refused', cmd: job.cmd });

/** The answer that nothing was tried: it is as new as it was, and is asked for again. */
export const later = (job: { cmd: number }): PortEvent => ({ type: 'refused', cmd: job.cmd, held: true });

/**
 * An email is asked for, and this one is not waited for any longer. Nothing
 * was tried, and it is asked for again. But where a star was pressed for it in
 * a row that left the list before it could say so, Gmail was told, and nobody
 * knows what it made of that: this is said as it is. Said to be as new as it
 * was, a z right after it had nothing to take back, and the star was gone in
 * Gmail and stood on our screen. (Where no more shows of it the core asks for
 * it once more, and then the email itself says how it is.)
 */
export function putOff(job: Act, change: Change | null, { loop, answers }: Pick<Tools, 'loop' | 'answers'>): void {
  if (job.pressed && change) answers.tell(job.cmd, job.op, job.ids, false, change);
  else loop.over(later(job));
}

/** The change cannot be made in Gmail's reader, and nothing came of trying: its row in the list has a way of its own. */
export function notInReader(job: Act, { loop, inRow }: Tools): void {
  inRow.add(job.cmd);
  loop.over({ type: 'refused', cmd: job.cmd, row: true });
}
