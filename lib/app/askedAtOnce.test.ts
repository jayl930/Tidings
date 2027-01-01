/**
 * The browser's Back right after a bundle was clicked and an email asked for in it, while Gmail is at something else: the
 * email has no step of its own yet, and only that email is left. (Random use, "21,paged,backs" and "5,paged,backs".)
 */
import { afterEach, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { pageStarted, type PageWorld } from '../fakepage/world';
import type { TestPage } from '../fakepage/testPage';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const [WORK, NEWS] = ['label:Work', 'label:News'];

let w: PageWorld;
afterEach(() => w.dispose());

it.each([true, false])('leads to the list of that bundle, and no further (split: %s)', (split) => {
  w = pageStarted(Array.from({ length: 12 }, (_, i) => 12 - i).map((n) => mail(t(n), [n % 2 ? 'Work' : 'News'])), { screen: true, split, standsAhead: false, page: 4 });
  const page = w.gmail as TestPage;
  w.sched.advance(20_000);
  w.core.show(NEWS!, 'list');
  w.sched.advance(3000);
  // Gmail is on its way to page 2, for all of the inbox.
  w.runner.refresh(true);
  for (let ms = 0; ms < 8000 && page.address !== 'inbox/p2'; ms += 5) w.sched.advance(5);
  expect(page.address).toBe('inbox/p2');
  w.core.show(WORK!, 'list');
  w.core.open(t(3));
  page.browserBack();
  for (let ms = 0; ms < 6000; ms += 20) {
    expect([w.core.view.key, w.core.view.open], `${ms} ms after it`).toEqual([WORK, null]);
    w.sched.advance(20);
  }
  page.browserBack();
  w.sched.advance(3000);
  expect(w.core.view.key, 'and Back once more to the one before').toBe(NEWS);
});
