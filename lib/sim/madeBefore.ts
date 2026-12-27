/**
 * For random use (randomRun.ts): changes of ours that something else came
 * after. A command that goes in parts is called done with its last part. By
 * then a new message, or somebody elsewhere, may have changed mail of its
 * first part: that says nothing against the command.
 */
import { aspect } from '../core/ops';
import type { Op, ThreadId } from '../core/types';
import type { Truth } from './truth';

/** What a new message in a conversation does to it. */
export const BY_MESSAGE: readonly Op[] = [{ type: 'inbox', from: 'archive' }, { type: 'read', on: false }];

/** The commands Gmail has made to this mail so far (`did`), of those that are about the same thing as one of `ops`, which comes to it now. (Also one that is done: more mail can join it.) */
export const madeBefore = (did: Truth['did'], id: ThreadId, ops: readonly Op[]): number[] =>
  did.filter((d) => d.ids.includes(id) && ops.some((op) => aspect(op) === aspect(d.op))).map((d) => d.cmd);
