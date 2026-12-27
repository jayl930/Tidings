/**
 * When the whole inbox is read again after Gmail showed something else: the
 * core, the runner and the engine on the stand-in page, with an inbox of
 * several pages.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import type { TestPage } from '../fakepage/testPage';
import { appWorld, pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { cleanHash } from './dom';
import { WHOLE_MS } from './whole';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i)));

const ARCHIVE = { type: 'archive' } as const;
const SEEDS = [1, 2, 3, 4, 5, 6];

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

/** Time passes, and the further pages of the inbox that Gmail's address names meanwhile are told. */
function through(w: { sched: { advance(ms: number): void }; gmail: TestPage }, ms: number): string[] {
  const seen: string[] = [];
  for (let at = 0; at < ms; at += 10) {
    w.sched.advance(10);
    const page = /^inbox\/p\d+$/.exec(cleanHash(w.gmail.address))?.[0];
    if (page && seen.at(-1) !== page) seen.push(page);
  }
  return seen;
}
/** Five pages of three, all of it read some twenty seconds ago. Nothing done elsewhere reaches Gmail's list by itself. */
const world = (seed = 1): PageWorld => pageStarted(box(15), { seed, page: 3, quirks: { bySelf: 0 } });
const inbox = (w: PageWorld): number => w.core.rows().length;

describe('back on the inbox after something else of Gmail\'s', () => {
  it('a moment after all of it was read: the first page is loaded afresh, and the address runs through no other', () => {
    for (const seed of SEEDS) {
      for (const place of ['sent', 'starred', 'search/lunch']) {
        const w = world(seed);
        w.gmail.visit(place);
        w.sched.advance(3000);
        const { presses } = w.gmail;
        w.gmail.elsewhere(t(14), { type: 'star', on: true });
        w.gmail.visit('inbox');
        const at = `seed ${seed} ${place}`;
        expect(through(w, 5000), at).toEqual([]);
        expect(w.gmail.presses, at).toBe(presses + 1);
        expect(w.core.facts(t(14))!.starred, at).toBe(true);
        w.dispose();
      }
    }
  });

  it('mail that left a further page meanwhile is off our list within seconds, also with new mail in its place', () => {
    for (const seed of SEEDS) {
      for (const more of [false, true]) {
        const w = world(seed);
        w.gmail.visit('sent');
        w.sched.advance(3000);
        w.gmail.elsewhere(t(4), ARCHIVE);
        if (more) w.gmail.arrive(mail(t(16)));
        w.gmail.visit('inbox');
        const at = `seed ${seed} ${more}`;
        expect(through(w, 12_000), at).toContain('inbox/p2');
        expect(w.core.facts(t(4))?.inbox ?? false, at).toBe(false);
        expect(inbox(w), at).toBe(more ? 15 : 14);
        w.dispose();
      }
    }
  });

  it('what the first page cannot tell is seen once the last reading of all of it is one timer old, and not again after that', () => {
    const w = world();
    w.gmail.visit('sent');
    w.sched.advance(3000);
    w.gmail.elsewhere(t(4), { type: 'star', on: true });
    w.gmail.visit('inbox');
    expect(through(w, WHOLE_MS - 30_000)).toEqual([]);
    expect(w.core.facts(t(4))!.starred).toBe(false);
    expect(through(w, 25_000)).toEqual(['inbox/p2', 'inbox/p3', 'inbox/p4', 'inbox/p5']);
    expect(w.core.facts(t(4))!.starred).toBe(true);
    expect(through(w, WHOLE_MS * 2)).toEqual([]);
    w.dispose();
  });

  it('read for another reason meanwhile, it is not read once more for having been away', () => {
    const w = world();
    w.gmail.visit('sent');
    w.sched.advance(3000);
    w.gmail.elsewhere(t(4), ARCHIVE);
    w.gmail.visit('inbox');
    expect(through(w, 15_000)).toEqual(['inbox/p2', 'inbox/p3', 'inbox/p4', 'inbox/p5']);
    expect(through(w, WHOLE_MS * 2)).toEqual([]);
    w.dispose();
  });

  it('after a longer while all of it is read at once', () => {
    const w = world();
    w.gmail.visit('sent');
    w.sched.advance(WHOLE_MS);
    w.gmail.visit('inbox');
    expect(through(w, 8000)).toEqual(['inbox/p2', 'inbox/p3', 'inbox/p4', 'inbox/p5']);
    w.dispose();
  });

  it('gone and back again before the time is up, it is still read once and no later', () => {
    const w = world();
    for (let i = 0; i < 4; i++) {
      w.gmail.visit('sent');
      w.sched.advance(3000);
      w.gmail.visit('inbox');
      expect(through(w, 15_000), String(i)).toEqual([]);
    }
    expect(through(w, WHOLE_MS - 80_000).length).toBe(4);
    w.dispose();
  });
});

describe('ten minutes of ordinary use', () => {
  it('have the whole inbox read once every other minute at the most, however often Gmail showed something else', () => {
    const w = appWorld(box(15), { page: 3, quirks: { bySelf: 0 } });
    // (The last of these is no read: Gmail stands there for the user, lib/engine/ahead.ts. So a read is told by the page after it.)
    expect(through(w, 20_000)).toEqual(['inbox/p2', 'inbox/p3', 'inbox/p4', 'inbox/p5', 'inbox/p2']);
    let reads = 0;
    let trips = 0;
    // Every half a minute to another place of Gmail's for some seconds, and an email or a look at the list in between.
    for (const place of Array.from({ length: 20 }, (_, i) => ['starred', 'sent', 'search/lunch', 'drafts'][i % 4]!)) {
      w.gmail.visit(place);
      trips++;
      reads += through(w, 6000).filter((p) => p === 'inbox/p3').length;
      w.gmail.visit('inbox');
      reads += through(w, 24_000).filter((p) => p === 'inbox/p3').length;
    }
    expect(trips).toBe(20);
    expect(reads).toBeLessThanOrEqual(5);
    expect(reads).toBeGreaterThan(2);
    w.dispose();
  });
});
