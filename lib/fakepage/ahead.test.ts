/** The mail of a list, as Gmail loads it ahead (ahead.ts). The numbers are those of round 24. */
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import { KEPT_MS, LoadsAhead } from './ahead';

const ids = (from: number, n: number): string[] => Array.from({ length: n }, (_, i) => 'thread-f:' + (from + i));
const PAGE = ids(1, 60);
const OTHER = ids(100, 60);

function gmail(): { sched: Sched; it: LoadsAhead; n: (of?: readonly string[]) => number; after: (ms: number) => void } {
  const sched = new Sched();
  const it = new LoadsAhead(sched);
  it.on = true;
  return { sched, it, n: (of = OTHER) => of.filter((id) => it.has(id)).length, after: (ms) => sched.advance(ms) };
}

describe('the mail of the list Gmail has on show', () => {
  it('is loaded from the top down, to the 50th row', () => {
    const g = gmail();
    g.it.shows(OTHER);
    expect(g.n()).toBe(0);
    g.after(3_000);
    expect([g.n(), g.it.has(OTHER[8]!), g.it.has(OTHER[9]!)]).toEqual([9, true, false]);
    g.after(4_000);
    expect(g.n()).toBe(30);
    g.after(60_000);
    expect(g.n()).toBe(50);
  });
  it('is kept for a while after the list was left, and no more of it is loaded but what was asked for', () => {
    const g = gmail();
    g.it.shows(OTHER);
    g.after(3_000);
    g.it.shows(PAGE, true);
    g.after(3_000);
    expect(g.n()).toBe(15);
    g.after(KEPT_MS - 3_001);
    expect(g.n()).toBe(15);
    g.after(1);
    expect(g.n()).toBe(0);
    // And from the beginning again.
    g.it.shows(OTHER);
    g.after(1_000);
    expect(g.n()).toBe(5);
  });
  it('is kept for good where it is that of the first page of the inbox', () => {
    const g = gmail();
    g.it.shows(PAGE, true);
    g.after(15_000);
    g.it.shows(OTHER);
    g.after(200_000);
    expect(g.n(PAGE)).toBe(50);
    // What came in since is asked for as that page is on show again.
    g.it.shows(['thread-f:0', ...PAGE], true);
    expect([g.it.has('thread-f:0'), g.it.has(PAGE[0]!)]).toEqual([false, true]);
    g.after(15_000);
    expect(g.it.has('thread-f:0')).toBe(true);
  });
});
