import { beforeEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { ShownKeys } from './shownKeys';

const A = 'thread-f:1' as ThreadId;
const B = 'thread-f:2' as ThreadId;

describe('keys pressed on the picture of an email', () => {
  let pictured: ThreadId | null;
  let up: ThreadId | null;
  let done: string[];
  let keys: ShownKeys;
  const press = (key: string): boolean => keys.keep({ key, shift: false });
  beforeEach(() => {
    [pictured, up, done] = [A, null, []];
    keys = new ShownKeys({ pictured: () => pictured, up: () => up, act: ({ key }) => void done.push(`${key} on ${up}`) });
  });

  it('wait for that email, and are done to it once it is known, in their order and once', () => {
    expect([press('j'), press('e'), keys.some]).toEqual([true, true, true]);
    keys.look();
    expect(done).toEqual([]);
    up = A;
    keys.look();
    keys.look();
    expect([done, keys.some]).toEqual([[`j on ${A}`, `e on ${A}`], false]);
  });

  it('are done to no other email, nor when none comes up', () => {
    press('e');
    up = B;
    keys.look();
    [up, pictured] = [null, A];
    press('e');
    pictured = null;
    keys.look();
    up = A;
    keys.look();
    expect(done).toEqual([]);
  });

  it('are not kept where there is no picture, where the email is known, and after it was closed', () => {
    pictured = null;
    expect(press('e')).toBe(false);
    [pictured, up] = [A, A];
    keys.look();
    expect(press('e')).toBe(false);
    up = null;
    keys.look();
    expect(press('e')).toBe(false);
  });
});
