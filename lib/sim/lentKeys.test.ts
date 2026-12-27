/** Where the keys have to be in random use once time has passed (lentKeys.ts). */
import { expect, it } from 'vitest';
import { keysDue } from './lentKeys';

it('the keys stay where they are, but for those the label picker had from the panel: once it is gone they have to be back there', () => {
  // (No picker, or one that was opened from the list.)
  expect([keysDue('list', false, false), keysDue('panel', false, false)]).toEqual(['list', 'panel']);
  expect(keysDue('list', true, true)).toBe('list');
  expect(keysDue('list', true, false)).toBe('panel');
});
