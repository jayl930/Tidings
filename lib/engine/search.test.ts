/**
 * What the engine does so that nobody waits for the reading of a large
 * inbox, and for mail that is not in the inbox at all, scene by scene: a
 * read that ends early (scan.ts). The page is lib/fakepage's.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { GmailPort, RETRY_MS } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
/** An inbox of `n` conversations, the newest (the highest number) first. */
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));
const nums = (list: readonly { id: ThreadId }[]): string => list.map((r) => r.id.replace('thread-f:', '')).join(' ');

/** What the engine says, in short. */
const short = (ev: PortEvent): string => {
  if (ev.type === 'rows') return `${ev.asked ? 'answer' : 'rows'}${ev.complete ? ' whole' : ''}: ${nums(ev.rows)}`;
  if (ev.type === 'page' || ev.type === 'news') return `${ev.type}: ${nums(ev.rows)}`;
  if (ev.type === 'opened') return `${ev.asked ? 'answer ' : ''}opened ${ev.id === null ? 'none' : nums([{ id: ev.id }])}`;
  return ev.type;
};

interface Options {
  seed?: number;
  quirks?: Partial<Quirks>;
  /** Rows of the inbox on one page of Gmail's. */
  page?: number;
}

/** The engine alone on the page: the scene asks of it what the runner would, and hears what it says. */
function scene(mails: readonly Facts[], o: Options = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page);
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const said: PortEvent[] = [];
  /** What whoever listens does with each thing said, when the scene gives it something to do. */
  let heard: ((ev: PortEvent) => void) | null = null;
  let stamp = 0;
  const engine = new GmailPort(
    gmail.env,
    (ev) => {
      said.push(ev);
      heard?.(ev);
    },
    () => ++stamp,
  );
  gmail.start();
  engine.start();
  let from = 0;
  const s = {
    sched,
    gmail,
    engine,
    said,
    doc: gmail.doc,
    hear: (fn: ((ev: PortEvent) => void) | null) => void (heard = fn),
    /** What was said since this was last asked. */
    more: () => said.slice(from, (from = said.length)).map(short),
    read: () => engine.read(INBOX, ++stamp),
    /** Time passes until `is` holds: how long that took, ms. */
    until(is: () => boolean, limit = 60_000): number {
      const since = sched.now;
      while (!is()) {
        if (sched.now - since > limit) throw new Error('it never came to that');
        sched.advance(1);
      }
      return sched.now - since;
    },
    /** Time passes until the engine has said `what`. */
    hears(what: string) {
      const had = said.length;
      return s.until(() => said.slice(had).some((ev) => short(ev) === what));
    },
    readAll() {
      s.read();
      sched.drain();
      s.more();
    },
    end() {
      engine.stop();
      gmail.dispose();
    },
  };
  return s;
}
const steps = (gmail: TestPage): string[] => gmail.history.map((h, i) => (i === gmail.step ? '>' : '') + h.hash + (h.ours ? '*' : ''));
const inInbox = (id: ThreadId): string => 'inbox/' + longId(id);

/** The pages of a test are let go of only once the event loop has gone round. */
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('a read of the inbox that is hurried', () => {
  /** What a user waits for an email they open, from the list at rest. */
  const plain = (seed: number): number => {
    const s = scene(box(9), { seed, page: 3 });
    s.readAll();
    s.engine.open(t(9));
    const ms = s.hears('answer opened 9');
    s.end();
    return ms;
  };

  /** The moments of a read of three pages, by what Gmail shows then. */
  const moments: [when: string, there: (s: ReturnType<typeof scene>, pressed: number) => boolean, rows: string][] = [
    ['as it begins, with Refresh just pressed', (s, n) => s.gmail.presses === n + 1, ''],
    ['on the way to the second page', (s) => s.gmail.address === 'inbox/p2', '9 8 7'],
    ['with the second page read, on the way to the third', (s) => s.gmail.address === 'inbox/p3', '9 8 7 6 5 4'],
    ['on the way back, all pages read', (s) => s.gmail.address === 'inbox' && s.gmail.onShow === 'aside', '9 8 7 6 5 4 3 2 1'],
    ['as the first page is loaded once more', (s, n) => s.gmail.presses === n + 2, '9 8 7 6 5 4 3 2 1'],
  ];

  for (const [when, there, rows] of moments) {
    it(`${when}: ends at once with the rows it has, and the email comes up as fast as from the list`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const s = scene(box(9), { seed, page: 3 });
        s.readAll();
        const { presses } = s.gmail;
        s.read();
        s.until(() => there(s, presses));
        s.sched.advance(seed * 2);
        s.more();
        s.engine.hurry();
        // Never answered from inside the call itself.
        expect(s.more()).toEqual([]);
        s.sched.advance(0);
        expect(s.more(), `seed ${seed}`).toEqual([`answer: ${rows}`]);
        // Nothing of it goes on: Gmail stays where it is until the next thing is asked.
        s.engine.open(t(5));
        const ms = s.hears('answer opened 5');
        expect(ms, `seed ${seed}`).toBeLessThan(1610);
        expect(s.gmail.address).toBe(inInbox(t(5)));
        // The step below the email is the first page of the inbox, wherever Gmail was as the read ended.
        expect(steps(s.gmail), `seed ${seed}`).toEqual(['inbox', `>${inInbox(t(5))}*`]);
        s.sched.advance(20_000);
        expect(s.gmail.opened, 'the email stays').toBe(t(5));
        s.engine.close();
        s.hears('answer opened none');
        // Asked for once more, it comes out whole.
        s.read();
        s.sched.drain();
        expect(s.more().at(-1), `seed ${seed}`).toBe('answer whole: 9 8 7 6 5 4 3 2 1');
        expect(s.engine.broken).toBe(false);
        s.end();
      }
    });
  }

  it('costs the email no time: from the hurry to the email it is what it is from the list', () => {
    const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    const hurried = seeds.map((seed) => {
      const s = scene(box(9), { seed, page: 3 });
      s.sched.advance(2000);
      s.read();
      s.until(() => s.gmail.address === 'inbox/p2');
      s.sched.advance(seed * 11);
      s.engine.hurry();
      s.hear((ev) => ev.type === 'rows' && ev.asked && s.engine.open(t(9)));
      const ms = s.hears('answer opened 9');
      s.end();
      return ms;
    });
    // (An email Gmail loads for the first time takes 0.3 to 1.6s here, whichever way.)
    expect(Math.max(...hurried)).toBeLessThan(1610);
    expect(Math.abs(mean(hurried) - mean(seeds.map(plain)))).toBeLessThan(150);
  });

  it('is not made again by the engine itself, and leaves nothing to wait for', () => {
    const s = scene(box(9), { page: 3 });
    s.sched.advance(2000);
    s.read();
    s.until(() => s.gmail.address === 'inbox/p2');
    s.engine.hurry();
    s.sched.drain();
    // With nothing else asked, the page that was on its way comes, Gmail's list is back on its first page, and that is all.
    expect(s.more()).toEqual(['page: 9 8 7', 'rows: 9 8 7', 'answer: 9 8 7', 'news: 6 5 4']);
    expect(steps(s.gmail)).toEqual(['>inbox']);
    s.sched.advance(RETRY_MS * 10);
    expect([s.more(), s.sched.pending(), s.gmail.ticks()]).toEqual([[], 0, []]);
    s.end();
  });

  it('says nothing of the inbox it did not see: what was known stays known', () => {
    const s = scene(box(9), { page: 3 });
    s.readAll();
    s.read();
    s.until(() => s.gmail.address === 'inbox/p2');
    s.engine.hurry();
    s.sched.drain();
    s.more();
    // Mail that leaves the inbox elsewhere is still told by Gmail's count alone.
    s.gmail.elsewhere(t(1), { type: 'archive' });
    s.gmail.catchUp();
    s.sched.drain();
    expect(s.more()).toEqual(['stale']);
    s.end();
  });

  it('has its Refresh run out before another is pressed: Gmail would ignore that one, and its rows would pass for newer than they are', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene(box(3), { seed });
      s.sched.advance(2000);
      s.read();
      s.until(() => s.gmail.presses === 1);
      s.sched.advance(50);
      s.engine.hurry();
      s.sched.advance(0);
      s.read();
      s.sched.advance(200);
      expect(s.gmail.presses).toBe(1);
      s.sched.drain();
      expect([s.gmail.presses, s.more().at(-1)], `seed ${seed}`).toEqual([2, 'answer whole: 3 2 1']);
      s.end();
    }
  });

  it('that has yet to begin, with Gmail somewhere else, ends too', () => {
    const s = scene(box(3));
    s.readAll();
    s.gmail.visit('settings/general');
    s.sched.advance(1000);
    s.read();
    s.sched.advance(1000);
    s.engine.hurry();
    s.sched.advance(0);
    expect(s.more()).toEqual(['answer: ']);
    s.end();
  });

  it('does nothing when no read is with Gmail', () => {
    const s = scene(box(3));
    s.readAll();
    s.engine.hurry();
    s.engine.open(t(2));
    s.engine.hurry();
    s.sched.drain();
    expect(s.more()).toEqual(['answer opened 2']);
    expect(s.gmail.opened).toBe(t(2));
    s.end();
  });
});
