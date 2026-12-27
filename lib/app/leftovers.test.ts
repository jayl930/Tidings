/** What the structure in use kept of mail for itself goes in a browser that has gone over to the new one, and nowhere else. */
import { afterEach, describe, expect, it } from 'vitest';
import { ACCOUNT, appWorld, TestKept, type AppWorld } from '../fakepage/world';
import { Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { V2_KEY } from './flag';
import { emptyLeftovers, LATER_MS, LEFT } from './leftovers';

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** What stays of it. `word`: what is noted in the site's storage. `without`: what everybody runs. */
function after(word: string | null, without: 'old' | 'new'): string[] {
  const sched = new Sched();
  const kept = new TestKept(sched);
  for (const name of LEFT) kept.set(name + ACCOUNT, [{ id: '1', html: '<tr>Subject</tr>' }]);
  kept.set(LEFT[0] + 'other@example.com', ['theirs']);
  kept.set('local:labellog:' + ACCOUNT, ['mine']);
  const env = { after: (ms: number, fn: () => void) => (sched.after(ms, fn), () => {}) };
  emptyLeftovers(env, kept, ACCOUNT, () => ({ getItem: (key: string) => (key === V2_KEY ? word : null) }), without);
  sched.advance(LATER_MS - 1);
  // (Not in the first seconds of the tab.)
  expect(LEFT.filter((name) => kept.get(name + ACCOUNT)).length).toBe(3);
  sched.advance(2_000);
  expect([kept.get(LEFT[0] + 'other@example.com'), kept.get('local:labellog:' + ACCOUNT)]).toEqual([['theirs'], ['mine']]);
  return LEFT.filter((name) => kept.get(name + ACCOUNT));
}

describe('the copies the structure in use keeps of its lists', () => {
  it('go where the browser runs the new one, by itself or because it was told to', () => {
    expect([after(null, 'new'), after('1', 'old')]).toEqual([[], []]);
  });

  it('stay where it runs the one in use, though this tab was switched to the new one', () => {
    expect([after(null, 'old'), after('0', 'new')]).toEqual([[...LEFT], [...LEFT]]);
  });

  it('go in the tab of the user, and nothing is written where there are none', () => {
    const w = (world = appWorld([mail('thread-f:1', ['Work'])], {}));
    const site = w.gmail.doc.defaultView!.localStorage;
    site.setItem(V2_KEY, '1');
    w.kept.set(LEFT[0] + ACCOUNT, [{ id: '1', html: '<tr>Subject</tr>' }]);
    w.sched.advance(LATER_MS + 15_000);
    expect(w.kept.get(LEFT[0] + ACCOUNT)).toBeNull();
    expect(w.kept.written.filter(([key]) => LEFT.some((name) => key.startsWith(name))).map(([key]) => key)).toEqual([LEFT[0] + ACCOUNT]);
    site.removeItem(V2_KEY);
  });
});
