/**
 * What a look at one conversation by its id says of where it is, going by
 * its head, by what Gmail did to it, and by what was read of the inbox. The
 * way there and back is tried in away.test.ts and byId.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Op, ThreadId } from '../core/types';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import type { Told } from './answers';
import { mainView } from './dom';
import { seenIn, type Peeking } from './peek';

const T: ThreadId = 'thread-f:2';
const BACK: Op = { type: 'inbox', from: 'archive' };
let w: PageWorld;
afterEach(() => w.dispose());

/** It is up, its head has it in the inbox, and Gmail did this to it at 50. All of the inbox was read at `read`, and does not have it. */
function seen(op: Op, read: number): boolean {
  w = pageStarted([mail(T, ['A']), mail('thread-f:1')], {});
  w.core.open(T);
  for (let n = 0; n < 5000 && w.gmail.opened !== T; n++) w.sched.advance(1);
  w.sched.advance(1000);
  const tools = {
    inbox: { row: () => ({ facts: mail(T, ['A']) }), has: () => false, knownSince: () => read },
    answers: { since: () => [{ op, said: true, at: 50 } as Told] },
  } as unknown as Peeking;
  return seenIn(mainView(w.gmail.doc)!, T, tools).inbox;
}

describe('a conversation that was brought back into the inbox', () => {
  it('is there, where the inbox was not read since', () => expect(seen(BACK, 40)).toBe(true));
  it('has left it again, where all of the inbox was read since and does not have it: its head is behind', () => expect(seen(BACK, 60)).toBe(false));
});
