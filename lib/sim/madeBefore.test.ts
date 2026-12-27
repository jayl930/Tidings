/** Which changes of ours something else came after, for random use (madeBefore.ts). */
import { describe, expect, it } from 'vitest';
import type { Op, ThreadId } from '../core/types';
import { BY_MESSAGE, madeBefore } from './madeBefore';

describe('a command that goes in parts, and something else that comes to mail of its first part', () => {
  const did: { cmd: number; op: Op; ids: ThreadId[] }[] = [
    { cmd: 1, op: { type: 'archive' }, ids: ['first', 'other'] },
    { cmd: 2, op: { type: 'read', on: true }, ids: ['first'] },
    { cmd: 3, op: { type: 'star', on: true }, ids: ['first'] },
    { cmd: 4, op: { type: 'trash' }, ids: ['other'] },
  ];

  it('a new message is the later word on where mail is and on whether it is read, for what Gmail had made by then', () => {
    // (Random use, 1243 with two pages and more: a bundle was archived before all of the inbox was known, a message came into its first mail, and the rest was archived later.)
    expect(madeBefore(did, 'first', BY_MESSAGE)).toEqual([1, 2]);
    expect(madeBefore(did, 'rest', BY_MESSAGE)).toEqual([]);
  });

  it('and what somebody does elsewhere only on that very thing', () => {
    expect(madeBefore(did, 'first', [{ type: 'star', on: false }])).toEqual([3]);
  });
});
