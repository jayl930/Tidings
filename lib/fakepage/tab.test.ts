/** What the tab without a browser (tab.ts) tells Gmail of a Back, as Chromium does (e2e/engine-env.mjs). */
import { expect, it } from 'vitest';
import { ModelTab } from './tab';

/** On page 2 of the inbox, with its list below. What Gmail hears from here on. */
function onPage2(): { tab: ModelTab; heard: string[] } {
  const tab = new ModelTab();
  const heard: string[] = [];
  tab.go('inbox/p2', true, false);
  tab.onMove(() => heard.push(`${tab.address()} on step ${tab.step}`));
  return { tab, heard };
}

it('Gmail hears of a Back where a step is added on that way, too: once, as it stands in the end', () => {
  const { tab, heard } = onPage2();
  tab.steps.onWalk(() => tab.steps.hold(true));
  tab.back();
  expect([tab.address(), tab.step, heard]).toEqual(['inbox', 1, ['inbox on step 1']]);
});

it('and where the tab goes on from there: once, too', () => {
  const { tab, heard } = onPage2();
  let by = 0;
  tab.steps.onWalk(() => void (by++ || tab.steps.on(1)));
  tab.back();
  expect([tab.address(), heard]).toEqual(['inbox/p2', ['inbox/p2 on step 1']]);
});
