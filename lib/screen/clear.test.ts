/** How a whole bundle leaves and the next one comes in, by the numbers alone, and until when nobody has seen the next one. */
import { describe, expect, it } from 'vitest';
import type { Passage } from '../core/trail';
import { inSight, reckon, Turns, type Going } from './clear';
import type { Clock } from './motion';

const ids = (n: number, of = 'a'): string[] => Array.from({ length: n }, (_, i) => of + i);
/** Ten rows of 40 are in sight. */
const going = (more: Partial<Going>): Going => ({ out: [], into: [], whole: true, high: 40, sight: 400, was: 0, scroll: 0, ...more });
const delay = (m: { acts: { delay: number }[] } | undefined): number => m!.acts[0]!.delay;

describe('the rows in sight', () => {
  it('are the ones that show at least in part, with how far down each one stands', () => {
    expect(inSight(ids(30), { high: 40, sight: 100, scroll: 0 })).toEqual([['a0', 0], ['a1', 40], ['a2', 80]]);
    expect(inSight(ids(30), { high: 40, sight: 100, scroll: 50 })).toEqual([['a1', -10], ['a2', 30], ['a3', 70]]);
    // One that has just gone out at the top, and one that begins where the sight ends, are not.
    expect(inSight(ids(30), { high: 40, sight: 80, scroll: 40 })).toEqual([['a1', 0], ['a2', 40]]);
    expect(inSight([], { high: 40, sight: 80, scroll: 0 })).toEqual([]);
  });
});

describe('how a bundle goes and the next one comes', () => {
  it('the next one sets off once the last row that takes its turn has gone aside, however many there are below it', () => {
    const after = (n: number, sight = 4000, whole = true): number => reckon(going({ out: ids(n), into: ids(3, 'b'), sight, whole })).after;
    expect([1, 2, 12, 13, 50].map((n) => after(n))).toEqual([240, 268, 548, 548, 548]);
    // Only the rows in sight count.
    expect(after(50, 100)).toBe(296);
    // The last rows of a bundle that was not cleared as a whole leave together.
    expect(after(5, 4000, false)).toBe(240);
    // Nothing leaves: they come in at once.
    expect(after(0)).toBe(0);
  });

  it('a row that leaves stays where it stood, whatever the next list is scrolled to', () => {
    const { leaving, rows } = reckon(going({ out: ids(20), into: ids(20, 'b'), was: 80, scroll: 0 }));
    expect([...leaving].map(([id, l]) => [id, l.top]).slice(0, 2)).toEqual([['a2', 0], ['a3', 40]]);
    expect([leaving.size, rows.size, delay(rows.get('b0')), delay(rows.get('b9'))]).toEqual([10, 10, 240 + 9 * 28, 240 + 9 * 28 + 9 * 22]);
    const held = reckon(going({ out: ids(20), was: 80, scroll: 30 }));
    expect(held.leaving.get('a2')!.top).toBe(30);
  });
});

/** A clock that is moved by hand; `paint` is the next frame. */
function clockwork(): Clock & { go(ms: number): void; paint(): void } {
  let now = 0;
  let waits: { at: number; fn: () => void }[] = [];
  let frames: ((at: number) => void)[] = [];
  return {
    now: () => now,
    after(ms, fn) {
      const w = { at: now + ms, fn };
      waits.push(w);
      return () => void (waits = waits.filter((x) => x !== w));
    },
    frame(fn) {
      frames.push(fn);
      return () => void (frames = frames.filter((x) => x !== fn));
    },
    go(ms) {
      now += ms;
      for (const w of waits.filter((x) => x.at <= now)) if (waits.includes(w)) (waits.splice(waits.indexOf(w), 1), w.fn());
    },
    paint: () => frames.splice(0).forEach((fn) => fn(now)),
  };
}

describe('the turns the screen takes by itself', () => {
  const start = () => {
    const clock = clockwork();
    const core: { passage: Passage | null } = { passage: null };
    const turns = new Turns(core, clock);
    /** The core went, or came back, and our list is drawn for it. */
    const go = (from: string, to: string, more: Partial<Passage> = {}): Passage | null => {
      core.passage = { from, to, whole: true, back: false, ...more };
      return turns.news(from, to);
    };
    return { clock, core, turns, go };
  };

  it('are told once each, and only to a list that stands where the turn begins', () => {
    const { turns, go, core } = start();
    expect(turns.news(null, 'inbox')).toBeNull();
    expect(go('a', 'b')).toEqual({ from: 'a', to: 'b', whole: true, back: false });
    expect(turns.news('b', 'b')).toBeNull();
    // Two steps in one drawing: our list still has the one before.
    core.passage = { from: 'b', to: 'c', whole: true, back: false };
    expect(turns.news('a', 'c')).toBeNull();
    // The last row of one the screen stays on is a row like any other; all of it is not.
    expect(go('c', 'c', { whole: false })).toBeNull();
    expect(go('c', 'c')).not.toBeNull();
    // One that was there before our list was is no news.
    expect(new Turns(core, clockwork()).news('c', 'c')).toBeNull();
  });

  it('leave the user in front of rows they have not seen until those have come in, counted from the first frame', () => {
    const { turns, go, clock } = start();
    go('a', 'b');
    expect(turns.unseen).toBe(true);
    turns.hide(296);
    clock.go(100);
    clock.paint();
    clock.go(296 + 259);
    expect(turns.unseen).toBe(true);
    clock.go(1);
    expect(turns.unseen).toBe(false);
    // No motion, or a page that paints nothing: it ends all the same, no sooner than the shortest there is.
    go('b', 'c');
    clock.paint();
    clock.go(499);
    expect(turns.unseen).toBe(true);
    clock.go(1);
    expect(turns.unseen).toBe(false);
    go('c', 'd');
    clock.go(500);
    clock.go(499);
    expect(turns.unseen).toBe(true);
    clock.go(1);
    expect(turns.unseen).toBe(false);
  });

  it('are over for the eyes with whatever the user brings on screen, with z, and where the screen stays', () => {
    const { turns, go, clock, core } = start();
    go('a', 'b');
    // Drawn again on the same bundle: still not seen.
    turns.news('b', 'b');
    expect(turns.unseen).toBe(true);
    turns.news('b', 'x');
    expect(turns.unseen).toBe(false);
    go('x', 'y');
    go('y', 'x', { back: true });
    expect(turns.unseen).toBe(false);
    go('x', 'x');
    expect(turns.unseen).toBe(false);
    // Missed by our list, which stood elsewhere: the rows are as new to the user.
    core.passage = { from: 'x', to: 'z', whole: false, back: false };
    turns.news('q', 'z');
    expect(turns.unseen).toBe(true);
    // An end that was set for the one before does not end this one.
    clock.paint();
    clock.go(300);
    go('z', 'w');
    clock.paint();
    clock.go(499);
    expect(turns.unseen).toBe(true);
  });

  it('a few rows that were a bundle\'s last leave, a great many only where all of it was cleared, and none when it comes back', () => {
    const { turns } = start();
    const p: Passage = { from: 'a', to: 'b', whole: false, back: false };
    expect([turns.out(ids(6), p).length, turns.out(ids(7), p).length, turns.out(ids(7), { ...p, whole: true }).length, turns.out(ids(3), { ...p, back: true }).length]).toEqual([6, 0, 7, 0]);
  });
});
