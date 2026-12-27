/** Where the keys have to be in random use once time has passed (lentKeys.ts). */
import { expect, it } from 'vitest';
import { keysDue, ownView } from './lentKeys';

it('the keys stay where they are, but for those the label picker had from the panel: once it is gone they have to be back there', () => {
  // (No picker, or one that was opened from the list.)
  expect([keysDue('list', false, false), keysDue('panel', false, false)]).toEqual(['list', 'panel']);
  expect(keysDue('list', true, true)).toBe('list');
  expect(keysDue('list', true, false)).toBe('panel');
});

it("a view of Gmail's own that came on show and is gone again at the end of the time that passed did come, and one that stays comes once", () => {
  let on: string | null = null;
  const view = ownView(() => on);
  expect(view.ends(), 'none').toBe(false);
  on = 'all';
  view.look();
  on = null;
  view.look();
  expect(view.ends(), 'there for a moment').toBe(true);
  expect(view.ends(), 'none since').toBe(false);
  on = 'sent';
  expect(view.ends(), 'there at the end').toBe(true);
  view.look();
  expect(view.ends(), 'there all along').toBe(false);
  on = 'all';
  expect(view.ends(), 'another one').toBe(true);
});
