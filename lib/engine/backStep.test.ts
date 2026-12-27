/**
 * The browser's Back on an email leads to our list, also where Gmail had put a
 * step of its own on ours a moment before (gmailPort.ts, `opening`). Random use
 * (993): it was sent to an archived mail by its id for a change, went to its
 * list of all mail instead, was sent there once more, and the user opened an
 * email meanwhile. The browser's Back led from that to the archived mail.
 * (Gmail is taken back over such a step by now: strays.ts. Where it cannot be,
 * with another step back on its way, it is sent on over it, as it was then, and
 * from there back over it as the email is opened: Env.go.)
 */
import { expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { pageWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;

it.each([true, false])("the browser's Back leads to the list from an email that was opened while Gmail was on its way elsewhere for the second time, taken back there: %s", (taken) => {
  const w = pageWorld([mail(t(3), []), mail(t(2), []), mail(t(1), ['A'])]);
  const { gmail, core, sched } = w;
  if (!taken) gmail.tab.takeBack = () => false;
  const until = (is: () => boolean): void => {
    for (let ms = 0; !is(); ms++) {
      if (ms > 60_000) throw new Error('it never came to that');
      sched.advance(1);
    }
  };
  w.runner.refresh();
  sched.drain();
  core.actOn([t(2)], { type: 'archive' });
  sched.drain();
  core.actOn([t(2)], { type: 'label', label: 'A', on: true });
  until(() => gmail.address.startsWith('all/'));
  // Gmail's own doing, as a new step of the tab.
  gmail.tab.go('all', true, false);
  until(() => gmail.address.startsWith('all/'));
  core.open(t(3));
  until(() => w.runner.showing() === t(3));
  // (What is left of that step lies ahead, for Forward.)
  const steps = gmail.history.map((h) => h.hash.replace(/\/.+/, '/*'));
  expect([gmail.step, steps]).toEqual([1, ['inbox', 'inbox/*', taken ? 'all' : 'inbox']]);
  expect(gmail.backLeadsToList()).toBe(true);
  // (And the change it was on its way for is made once that email is left.)
  core.close();
  sched.drain();
  expect(gmail.box.get(t(2))!.labels).toEqual(['A']);
  w.dispose();
});
