/**
 * A rule of random use: however many emails were read, the way back is one step longer for it
 * at most (lib/app/steps.ts). It holds for the steps up to the one the tab is on. (An email that
 * was closed leaves its step ahead of that, for Forward alone, until the user goes anywhere: 2410.)
 *
 * One step more is let be: the one by which Gmail has left an email by itself. That one and the step
 * of the email are both done with, and Back goes over both. They are there until nothing is asked of
 * Gmail any more, and that is 2.4 s where it has the inbox to read and Home to look for (2826,paged).
 */
import type { ModelTab } from './tab';

/** What is wrong with the tab's history. Null: nothing. */
export function tooLong(tab: ModelTab): string | null {
  const back = tab.history.slice(0, tab.step + 1);
  const done = tab.spare() && back.at(-2)?.ours ? 1 : 0;
  const ours = back.filter((h) => h.ours).length;
  return ours - done > back.length - ours ? `the tab's history has ${ours} steps of ours on ${back.length - ours} of Gmail's` : null;
}
