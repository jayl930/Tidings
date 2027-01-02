import { expect, it } from 'vitest';
import { Kept } from '../core/kept';
import { alike, keptRight } from './keptRight';

it('something that is kept and would be another thing now is seen, and only then', () => {
  const mail = [1, 2];
  const kept = new Kept<number[]>();
  const sum = (rev: number) => kept.of([rev], () => mail.slice());
  keptRight(() => {
    expect(sum(1)).toEqual([1, 2]);
    expect(sum(1)).toEqual([1, 2]);
    mail.push(3);
    expect(() => sum(1)).toThrow('what is kept is [1,2], and would be [1,2,3]');
    expect(sum(2)).toEqual([1, 2, 3]);
  });
  // (Outside of it nobody looks.)
  mail.push(4);
  expect(sum(2)).toEqual([1, 2, 3]);
});

it('maps and lists of objects are looked into', () => {
  expect(alike(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
  expect(alike(new Set(['a']), new Set(['b']))).toBe(false);
  expect(alike([{ id: 'a', ids: ['x'] }], [{ id: 'a', ids: ['x'] }])).toBe(true);
  expect(alike([{ id: 'a', ids: ['x'] }], [{ id: 'a', ids: ['y'] }])).toBe(false);
});
