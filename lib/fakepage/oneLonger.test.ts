/** What random use takes for too many steps in the tab's history (oneLonger.ts). */
import { expect, it } from 'vitest';
import { tooLong } from './oneLonger';
import { ModelTab } from './tab';

/** A screen of ours, and an email that was opened from it. */
const reading = (): ModelTab => {
  const tab = new ModelTab();
  tab.steps.hold(false);
  tab.go('inbox/a', true, true);
  return tab;
};

it('an email is one step more, and so are the two of one that Gmail has left by itself, until they are gone', () => {
  const tab = reading();
  expect(tooLong(tab)).toBeNull();
  tab.go('inbox', true, false);
  tab.steps.spares();
  expect([tab.history.filter((h) => h.ours).length, tab.spare(), tooLong(tab)]).toEqual([2, true, null]);
});

it('two emails one on top of the other are too many, with the list on top of them as well', () => {
  const tab = reading();
  tab.go('inbox/b', true, true);
  expect(tooLong(tab)).toBe("the tab's history has 2 steps of ours on 1 of Gmail's");
  tab.go('inbox', true, false);
  tab.steps.spares();
  expect(tooLong(tab)).toBe("the tab's history has 3 steps of ours on 1 of Gmail's");
});
