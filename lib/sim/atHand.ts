/**
 * For random use (randomRun.ts): the mail a change is about whose rows Gmail
 * has at hand on the first page of its inbox. No search is made for that.
 *
 * Not every row that stands there is at hand. Gmail takes one out a moment
 * after it was told to, and out of sight it can stand there for longer:
 * - one Gmail was told of before, for this very change, that gave no answer:
 *   it may be about to go. The same for mail Gmail was told to bring back,
 *   as long as nobody has read a row of it since (seed "1351,paged");
 * - for mail that is to come back into the inbox, any row that still stands
 *   there: it is the row of the archive that is taken back, and goes.
 */
import type { Op, ThreadId } from '../core/types';
import type { Truth } from './truth';

export const atHand = (gmail: Pick<Truth, 'kept' | 'box'>, op: Op, ids: readonly ThreadId[], told: readonly ThreadId[] = []): ThreadId[] =>
  gmail.kept(ids).filter((id) => !told.includes(id) && (op.type !== 'inbox' || !!gmail.box.get(id)?.inbox));
