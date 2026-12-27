/** Which rows of the first page count as at hand, for random use (atHand.ts). */
import { describe, expect, it } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { atHand } from './atHand';
import { mail } from './world';

const BACK: Op = { type: 'inbox', from: 'archive' };
/** Gmail's first page has a row of each of these: of 'in' as it is, of 'out' still, though that was archived. */
const box = new Map<ThreadId, Facts>([['in', mail('in')], ['out', { ...mail('out'), inbox: false }]]);
const gmail = { box, kept: (ids: readonly ThreadId[]) => ids.filter((id) => box.has(id)) };

describe('mail whose rows Gmail has at hand', () => {
  it('is what has a row on the first page, but for what Gmail was told of before', () => {
    expect(atHand(gmail, { type: 'archive' }, ['in', 'out', 'far'])).toEqual(['in', 'out']);
    expect(atHand(gmail, { type: 'archive' }, ['in', 'out', 'far'], ['out'])).toEqual(['in']);
  });

  it('is not what is to be brought back, by a row that is about to go', () => {
    // (Random use, 1091,calm: three were archived with an email up, z came before the list was on show again, and Gmail looked for them by a search.)
    expect(atHand(gmail, BACK, ['in', 'out', 'far'])).toEqual(['in']);
  });
});
