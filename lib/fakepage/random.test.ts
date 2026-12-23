/**
 * Random use against Gmail's page as the engine reads it: the same run and
 * the same rules as against the model (lib/sim/randomRun.ts), with the
 * engine, the runner and the core all in it. The engine reads and shows
 * for now, so the user moves about, reads, refreshes and wanders off in
 * Gmail, while mail comes in and changes elsewhere.
 *
 * TIDINGS_PAGE_SEEDS=300 npx vitest run lib/fakepage runs more of them,
 * TIDINGS_FROM=301 the next ones. One run with its last steps:
 * TIDINGS_ONE=59 (add ",paged" for an inbox of several pages and ",calm"
 * for a Gmail without habits).
 */
import { describe, expect, it } from 'vitest';
import { run, type Profile } from '../sim/randomRun';
import { ALL_QUIRKS, NO_QUIRKS, type FakePage, type Quirks } from './page';
import { pageWorld } from './world';

const SEEDS = Number(process.env.TIDINGS_PAGE_SEEDS ?? 40);
const FROM = Number(process.env.TIDINGS_FROM ?? 1);
const ONE = process.env.TIDINGS_ONE?.split(',');
const STEPS = 200;
const TIMEOUT = 60_000 + SEEDS * 3_000;

const AWAY = ['sent', 'search/in%3Asent', 'settings/general', 'label/A'];

/** Gmail's page with these habits, the engine reading it. */
const page = (quirks: Quirks): Profile => ({
  acts: false,
  // The list is back 0.1-0.4s after Gmail's Back button.
  backMs: 450,
  // The user can press Gmail's Back on an email our screen shows (Gmail's reader is on screen for that email
  // alone), and while Gmail is not on its way back to the list already: then the press changes nothing.
  readerUp(w) {
    const gmail = w.gmail as FakePage;
    return w.core.view.open === gmail.opened && w.runner.showing() === gmail.opened && !/^inbox(\/p\d+)?$/.test(gmail.address);
  },
  // Ids as Gmail makes them: the engine works the address of an email out from its id.
  id: (n) => 'thread-f:' + (1000 + n),
  make: (mails, o) => pageWorld(mails, { seed: o.seed, page: o.page, quirks, grouping: o.grouping, before: o.before }),
  check(w) {
    const gmail = w.gmail as FakePage;
    // The browser's Back, pressed on an email this code opened, comes back to the list.
    if (!gmail.backLeadsToList()) throw new Error("the browser's Back would not come back to the list");
    // However many emails were read, the tab's history is one step longer for it at most.
    const ours = gmail.history.filter((h) => h.ours).length;
    const others = gmail.history.length - ours;
    if (ours > others) throw new Error(`the tab's history has ${ours} steps of ours on ${others} of Gmail's`);
  },
  /** The user goes somewhere else in Gmail (another list, the settings), or comes back to the inbox. */
  extra(w, dice) {
    const gmail = w.gmail as FakePage;
    const away = !gmail.address.startsWith('inbox');
    const to = away ? 'inbox' : AWAY[Math.floor(dice() * AWAY.length)]!;
    gmail.visit(to);
    return `the user goes to ${to} in Gmail`;
  },
  settle(w) {
    const gmail = w.gmail as FakePage;
    if (!gmail.address.startsWith('inbox')) gmail.visit('inbox');
  },
});

describe.runIf(ONE)('one run', () => {
  it(`seed ${ONE}`, () => run(page(ONE!.includes('calm') ? NO_QUIRKS : ALL_QUIRKS), Number(ONE![0]), ONE!.includes('paged'), STEPS));
});

/** Lets the test runner breathe: a long sweep in one go keeps it from hearing of its own worker. */
const breathe = (seed: number) => (seed % 10 ? undefined : new Promise<void>((done) => setImmediate(done)));

describe.skipIf(ONE)('random use against the page the engine reads', () => {
  it(`Gmail on its best behaviour, ${SEEDS} runs`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(page(NO_QUIRKS), seed, seed % 2 === 0, STEPS);
      await breathe(seed);
    }
  });

  it(`Gmail with every habit it has, ${SEEDS} runs with the inbox on one page and ${SEEDS} with it on several`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(page(ALL_QUIRKS), seed, false, STEPS);
      run(page(ALL_QUIRKS), seed, true, STEPS);
      await breathe(seed);
    }
  });

  it('a run comes out the same from the same seed', () => {
    const record = () => {
      const w = pageWorld(
        Array.from({ length: 9 }, (_, i) => ({ id: 'thread-f:' + (100 + i), inbox: true, unread: true, starred: false, important: false, attachment: false, labels: [], labelColors: {}, senders: ['S'], subject: 's' })),
        { seed: 42, page: 4, quirks: ALL_QUIRKS },
      );
      w.runner.refresh();
      w.sched.advance(4000);
      w.core.open('thread-f:103');
      w.sched.advance(3000);
      w.gmail.arrive({ id: 'thread-f:900', inbox: true, unread: true, starred: false, important: false, attachment: false, labels: [], labelColors: {}, senders: ['S'], subject: 'new' });
      w.core.close();
      w.sched.drain();
      const out = w.said.map((e) => JSON.stringify(e));
      w.dispose();
      return out;
    };
    const first = record();
    expect(record()).toEqual(first);
    expect(first.length).toBeGreaterThan(5);
  });
});
