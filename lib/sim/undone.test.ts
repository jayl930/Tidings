import { expect, it } from 'vitest';
import { Undone } from './undone';

it('an Undo that may have been for several changes was for what stood before the hand on Gmail, and does not after it', () => {
  const did = [
    { cmd: 1, op: { type: 'archive' } as const, ids: ['t1'] },
    { cmd: 2, op: { type: 'archive' } as const, ids: ['t2', 't3'] },
    { cmd: 3, op: { type: 'archive' } as const, ids: ['t4'] },
  ];
  // (t3 had been off before that: somebody else did it.)
  const off = new Set(['2 t3']);
  const undone = new Undone(did, ({ cmd, id }) => !off.has(`${cmd} ${id}`));
  undone.before();
  expect(undone.of([1, 2])).toEqual([]);
  off.add('2 t2').add('3 t4');
  // (Nobody named the third one: that it is off is no word of the user's.)
  expect(undone.of([1, 2])).toEqual([{ cmd: 2, id: 't2' }]);
  undone.before();
  expect(undone.of([1, 2, 3])).toEqual([]);
});
