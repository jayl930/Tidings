/**
 * Random keys against the model of Gmail (see randomRun.ts for the run and
 * its rules).
 *
 * TIDINGS_SEEDS=500 npx vitest run lib/sim runs more of them,
 * TIDINGS_FROM=501 the next 500. Many conversations are changed by way of a
 * search (lib/core/gather.ts) in runs of their own, and one after the other in
 * the rest: that way is what is left where nothing comes of the search. With
 * TIDINGS_GATHERS=1 all runs have the first.
 */
import { describe, expect, it } from 'vitest';
import { ALL_HABITS, NO_HABITS, type FakeGmail, type Habits } from './fakeGmail';
import { cleared, gathered, run, trips, type Profile } from './randomRun';
import { rng } from './sched';
import { mail, world } from './world';

const SEEDS = Number(process.env.TIDINGS_SEEDS ?? 200);
/** The first seed: TIDINGS_FROM=501 TIDINGS_SEEDS=500 runs seeds 501 to 1000. */
const FROM = Number(process.env.TIDINGS_FROM ?? 1);
/** Runs are quick (a few hundredths of a second each), but there are many. */
const TIMEOUT = 60_000 + SEEDS * 400;
/**
 * To look at one run: TIDINGS_ONE=59 (add ",paged" for an inbox of several pages, ",calm" for a Gmail without habits and ",gathers" for changes by way of a search).
 * Several, each by itself: TIDINGS_ONE="59 60,paged".
 */
const ONE = process.env.TIDINGS_ONE?.split(' ').map((s) => s.split(','));

/** How much of the habit of reads that come out incomplete a run has: two in five none of it, one in five all of it. */
const share = (seed: number): number => [0, 0, 0.2, 0.5, 1][Math.floor(rng(seed * 31 + 7)() * 5)]!;

/** The model of Gmail with these habits: the whole core against it, every key. */
const model = (habits: Habits, gathers = !!process.env.TIDINGS_GATHERS): Profile => ({
  acts: true,
  backMs: 0,
  finds: (w, list) => (w.gmail as FakeGmail).finds(list),
  // (In one run of five no row says whether its mail is important.)
  make: (mails, o) => world(mails, { unmarked: o.seed % 5 === 2, seed: o.seed, page: o.page, habits: { ...habits, cutRead: habits.cutRead * share(o.seed) }, grouping: o.grouping, goesOn: o.goesOn, before: o.before, gathers }),
});
const CALM = model(NO_HABITS);
const HABITS = model(ALL_HABITS);
const GATHERS = model(ALL_HABITS, true);

describe.runIf(ONE)('one run', () => {
  for (const one of ONE ?? []) it(`seed ${one}`, () => run(one.includes('calm') ? CALM : one.includes('gathers') ? GATHERS : HABITS, Number(one[0]), one.includes('paged'), 300));
});

/** Lets the test runner breathe: a long sweep in one go keeps it from hearing of its own worker. */
const breathe = (seed: number) => (seed % 50 ? undefined : new Promise<void>((done) => setImmediate(done)));

describe.skipIf(ONE)('random keys against the model of Gmail', () => {
  it(`Gmail on its best behaviour, ${SEEDS} runs`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(CALM, seed, seed % 2 === 0, 300);
      await breathe(seed);
    }
  });

  it(`Gmail with every habit it has, ${SEEDS} runs with the inbox on one page and ${SEEDS} with it on several`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(HABITS, seed, false, 300);
      run(HABITS, seed, true, 300);
      await breathe(seed);
    }
  });

  it(`many conversations changed by way of a search, ${Math.ceil(SEEDS / 4)} runs with the inbox on several pages`, { timeout: TIMEOUT }, async () => {
    const before = gathered.times;
    for (let seed = FROM; seed < FROM + SEEDS / 4; seed++) {
      run(GATHERS, seed, true, 300);
      await breathe(seed);
    }
    if (SEEDS >= 20) expect(gathered.times - before).toBeGreaterThan(SEEDS / 8);
  });

  it('Gmail left the email that was up in quiet moments of these runs, time and again', () => {
    expect(trips.times).toBeGreaterThan(SEEDS / 8);
  });

  it('whole bundles were cleared in these runs, and brought back on screen, time and again', () => {
    expect(cleared.bundles).toBeGreaterThan(SEEDS);
    expect(cleared.back).toBeGreaterThan(SEEDS / 4);
  });

  it('a run comes out the same from the same seed', () => {
    const first = record(42);
    expect(record(42)).toEqual(first);
    expect(first.length).toBeGreaterThan(20);
  });
});

/** What Gmail was asked in a short run: the fingerprint of a seed. */
function record(seed: number): string[] {
  const dice = rng(seed);
  const w = world(
    Array.from({ length: 12 }, (_, i) => mail('t' + i, i % 3 ? ['A'] : [])),
    { seed, habits: ALL_HABITS },
  );
  w.runner.refresh();
  for (let i = 0; i < 80; i++) {
    const k = dice();
    if (k < 0.4) w.core.act({ type: 'archive' });
    else if (k < 0.6) w.core.move(1);
    else if (k < 0.75) w.core.undo();
    else w.core.act({ type: 'star', on: k < 0.9 });
    w.sched.advance(Math.floor(dice() * 800));
  }
  w.sched.drain();
  return w.calls.map((c) => JSON.stringify(c));
}
