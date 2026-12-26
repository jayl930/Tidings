/** What the user of random use does on the page (onScreen.ts), where it has to be something that a user can do. */
import { afterEach, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { mail } from '../sim/world';
import { onScreen } from './onScreen';
import { pageStarted, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
let w: PageWorld;
afterEach(() => w.dispose());

it("? pressed where it is Gmail's brings Gmail's own help, which covers the page: it is closed before anything is clicked", () => {
  w = pageStarted([mail(t(2)), mail(t(1))], { screen: true });
  w.gmail.keys = true;
  // (The keys stay with our list, where ? is Gmail's. In a run it is Gmail being on its way that does that.)
  w.core.zone = () => {};
  // The foot of the panel, then ?, then the shortest wait.
  const dice = [0.8, 0.1, 0];
  const up: (string | null)[] = [];
  expect(onScreen(w, () => dice.shift() ?? 0, (ms) => (up.push(w.gmail.windows.up), w.sched.advance(ms)), () => {})).toBe('? Escape');
  expect([up, w.gmail.windows.up]).toEqual([['help'], null]);
});
