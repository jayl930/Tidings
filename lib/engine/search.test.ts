/**
 * What the engine does so that nobody waits for the reading of a large
 * inbox, and for mail that is not in the inbox at all, scene by scene: a
 * read that ends early (scan.ts). The page is lib/fakepage's.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, searchOf, type Facts, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { GmailPort, KEPT_FOUND, RETRY_MS, SEARCH_MS } from './gmailPort';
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
  if (ev.type === 'entered') return `entered ${nums([ev])}`;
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
    open(n: number) {
      gmail.wanted = t(n);
      engine.open(t(n));
    },
    read: () => engine.read(INBOX, ++stamp),
    search(words: string, page?: number) {
      const list = searchOf(words);
      engine.read(list, ++stamp, page);
      return { list, stamp };
    },
    /** Time passes until a read is answered. */
    answer() {
      const had = said.length;
      return s.until(() => said.slice(had).some((ev) => ev.type === 'rows' && ev.asked));
    },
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

describe('the first search of a tab, which Gmail leaves by itself for the inbox it has just loaded', () => {
  /** Gmail goes to `where` a moment after each time it was sent to a search, `times` times. */
  function leaves(times: number, where = 'inbox') {
    const s = scene(box(3), { page: 5 });
    s.until(() => s.said.length > 0);
    let sent = 0;
    s.search('is:starred');
    const had = s.said.length;
    s.until(() => {
      if (s.gmail.address.startsWith('search') && sent < times) {
        sent++;
        s.sched.advance(200);
        // (To anything but its inbox it is the user who takes it.)
        if (where === 'inbox') s.gmail.tab.go(where, false, false);
        else s.gmail.visit(where);
      }
      return s.said.slice(had).some((ev) => ev.type === 'rows' && ev.asked);
    });
    return { s, sent };
  }

  it('is made again, three times in all', () => {
    for (const [times, came] of [[1, true], [2, true], [3, false], [9, false]] as const) {
      const { s, sent } = leaves(times);
      expect([sent, s.engine['searches'].came], String(times)).toEqual([Math.min(times, 3), came]);
      s.end();
    }
  });

  it('is not where it is gone to something else', () => {
    const { s, sent } = leaves(9, 'inbox/p2');
    expect([sent, s.gmail.address]).toEqual([1, 'inbox/p2']);
    s.end();
  });

  it('and not once a search came through: that is the user leaving it', () => {
    const { s } = leaves(0);
    s.until(() => s.gmail.address === 'inbox');
    s.search('is:unread');
    s.until(() => s.gmail.address.startsWith('search'));
    s.sched.advance(200);
    s.gmail.tab.go('inbox', false, false);
    s.answer();
    expect([s.more().at(-1), s.gmail.address]).toEqual(['answer: ', 'inbox']);
    s.end();
  });
});

describe('the user goes somewhere by a link of Gmail\'s while a search of ours is made', () => {
  /** Gmail is at the search, whose list has come or not, `ms` after it was sent there. */
  function at(ms: number, seed = 1) {
    const s = scene(box(3), { seed, page: 5 });
    s.until(() => s.said.length > 0);
    s.search('is:starred');
    s.until(() => s.gmail.address.startsWith('search'));
    s.sched.advance(ms);
    return s;
  }

  it('to the inbox: the tab\'s history is one step longer in the end, as without that, and the search is made all the same', () => {
    for (const ms of [0, 5, 100, 400, 900]) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = at(ms, seed);
        s.gmail.visit('inbox');
        // Our list stands from the click on, and nothing Gmail has up behind it is anybody's.
        s.until(() => s.said.some((ev) => ev.type === 'rows' && ev.asked), 60_000);
        s.until(() => {
          expect([s.engine.atHome(), s.engine.showing()], `${ms} ms, seed ${seed}`).toEqual([true, null]);
          return s.gmail.address === 'inbox' && s.gmail.onShow === 'home';
        });
        s.sched.drain();
        expect([steps(s.gmail), s.engine['searches'].came], `${ms} ms, seed ${seed}`).toEqual([['inbox', '>inbox*'], true]);
        s.end();
      }
    }
  });

  it('to the inbox, again and again: no click costs a step', () => {
    const s = at(100);
    for (let i = 0; i < 5; i++) {
      s.gmail.visit('inbox');
      s.sched.drain();
      // (Once a search has come through in the tab, the click ends one for good: Gmail stays on the step it began at,
      // and what lies ahead of that is gone with the next step.)
      expect(steps(s.gmail), `click ${i}`).toEqual(i ? ['>inbox', 'search/is%3Aunread*', 'inbox'] : ['inbox', '>inbox*']);
      if (i) s.gmail.browserForward();
      s.sched.drain();
      expect(steps(s.gmail).slice(0, 2), `the browser's Forward after click ${i}`).toEqual(['inbox', '>inbox*']);
      s.gmail.browserBack();
      s.sched.drain();
      s.search('is:unread');
      s.until(() => s.gmail.address.startsWith('search'));
      s.sched.advance(100);
    }
    s.end();
  });

  it('to the inbox, in a browser, which goes back a moment after it is told: it is told once, and nothing is asked of Gmail before', () => {
    for (const ms of [0, 100, 900]) {
      const s = at(ms);
      const { tab } = s.gmail;
      const now = tab.rewind.bind(tab);
      let [told, went] = [0, false];
      tab.rewind = () => {
        if (!tab.atop()) return now();
        told++;
        s.sched.after(700, () => ((went = true), now()));
        return true;
      };
      s.gmail.visit('inbox');
      s.until(() => {
        if (went) return true;
        // (Sent on before that, Gmail would leave the step of the click for the one of the search by itself: Env.go.)
        expect([tab.step, steps(s.gmail).length, s.gmail.address], `${ms} ms`).toEqual([2, 3, 'inbox']);
        return false;
      }, 2000);
      s.sched.drain();
      expect([told, steps(s.gmail), s.engine['searches'].came], `${ms} ms`).toEqual([1, ['inbox', '>inbox*'], true]);
      s.end();
    }
  });

  it('to another view: the browser\'s Back brings them to the inbox, not to a list they never asked for', () => {
    const s = at(100);
    s.gmail.visit('starred');
    s.sched.drain();
    expect(s.gmail.address).toBe('starred');
    s.gmail.browserBack();
    s.until(() => s.gmail.address === 'inbox', 1000);
    s.until(() => {
      expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, null]);
      return s.gmail.onShow === 'home';
    });
    s.sched.drain();
    expect(steps(s.gmail)).toEqual(['inbox', '>inbox*', 'starred']);
    // The same search made by the user is theirs, and so is the way back to it.
    const theirs = s.gmail.history.length;
    s.gmail.visit('search/is%3Astarred');
    s.sched.advance(3000);
    s.gmail.visit('starred');
    s.sched.advance(3000);
    s.gmail.browserBack();
    s.sched.advance(3000);
    expect([s.gmail.address, theirs]).toEqual(['search/is%3Astarred', 3]);
    s.end();
  });
});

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

  it('has no Refresh before the further pages where a search went first in the tab, and says nothing of the first page until the one after them', () => {
    const s = scene(box(9), { page: 3 });
    s.search('is:starred');
    s.answer();
    s.more();
    s.read();
    s.until(() => s.gmail.address === 'inbox/p3');
    expect([s.gmail.presses, s.more()]).toEqual([0, ['news: 6 5 4']]);
    // Cut short here, what it says of is what was loaded for it.
    s.engine.hurry();
    s.sched.advance(0);
    expect(s.more()).toEqual(['answer: 6 5 4']);
    s.until(() => s.gmail.address === 'inbox');
    s.read();
    s.answer();
    expect([s.gmail.presses, s.more().at(-1)]).toEqual([1, 'answer whole: 9 8 7 6 5 4 3 2 1']);
    // Any other read has the one before them too.
    s.read();
    s.answer();
    expect(s.gmail.presses).toBe(3);
    s.end();
  });

  it('that way too the inbox is whole only where its first page is as it was: else it is gone through once more', () => {
    const s = scene(box(9), { page: 3 });
    s.search('is:starred');
    s.answer();
    s.read();
    s.until(() => s.gmail.address === 'inbox/p3');
    s.gmail.elsewhere(t(8), { type: 'archive' });
    s.gmail.arrive(m(10));
    s.answer();
    const answer = s.said.at(-1)!;
    expect([short(answer), s.gmail.presses]).toEqual(['answer whole: 10 9 7 6 5 4 3 2 1', 2]);
    s.end();
  });

  it('a page that has stood for a while is loaded afresh first all the same, and so is the only one', () => {
    const old = scene(box(9), { page: 3 });
    old.search('is:starred');
    old.sched.advance(30_000);
    old.read();
    old.answer();
    expect([old.gmail.presses, old.more().at(-1)]).toEqual([2, 'answer whole: 9 8 7 6 5 4 3 2 1']);
    old.end();
    const one = scene(box(2));
    one.search('is:starred');
    one.answer();
    one.read();
    one.answer();
    expect(one.gmail.presses).toBe(1);
    one.end();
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

const STARRED = 'is:starred -in:inbox';
/** Mail that is not in the inbox any more. */
const old = (n: number, more: Partial<Facts> = {}): Facts => m(n, { inbox: false, starred: true, ...more });

describe("a search of Gmail's, behind our list", () => {
  it('is answered with the rows it finds, as each conversation is, and Gmail is back on its inbox', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene([...box(3), old(20, { labels: ['Work'], labelColors: { Work: '#16a765' }, unread: true }), old(21, { trash: true }), old(22)], { seed });
      s.readAll();
      const home = s.engine.homeView();
      const inbox = nums(s.gmail.query(INBOX));
      const asked = s.search(STARRED);
      const ms = s.answer();
      const ev = s.said.at(-1)!;
      expect(s.more(), `seed ${seed}`).toEqual(['answer whole: 20 22']);
      expect(ev).toMatchObject({ type: 'rows', list: asked.list, stamp: asked.stamp, complete: true, asked: true });
      expect(ev.type === 'rows' && ev.rows[0]).toMatchObject({ id: t(20), inbox: false, trash: false, starred: true, unread: true, labels: ['Work'], labelColors: { Work: '#16a765' } });
      // 1.4 to 2.3s the first time, and some milliseconds for the count.
      expect(ms, `seed ${seed}`).toBeLessThan(2400);
      s.sched.drain();
      // Back as it was: the same list with the same rows, and none of it was news.
      expect(s.more(), `seed ${seed}`).toEqual([]);
      expect([s.gmail.onShow, s.gmail.address, s.engine.homeView() === home, nums(s.gmail.query(INBOX)) === inbox, s.gmail.presses]).toEqual(['home', 'inbox', true, true, 1]);
      s.end();
    }
  });

  it('is sent to the address Gmail itself writes for the words, at one step of the history however many there are', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    for (const [words, address] of [
      [STARRED, 'search/is%3Astarred+-in%3Ainbox'],
      ['label:to-do OR has:yellow-star', 'search/label%3Ato-do+OR+has%3Ayellow-star'],
      [STARRED, 'search/is%3Astarred+-in%3Ainbox'],
    ] as const) {
      s.search(words);
      s.until(() => s.gmail.address !== 'inbox');
      expect([s.gmail.address, s.gmail.history.length]).toEqual([address, 2]);
      s.sched.drain();
      expect(s.more()).toEqual(['answer whole: 20']);
    }
    // The browser's Back leads out of the list as before it: to the inbox at the step below.
    expect(steps(s.gmail)).toEqual(['inbox', '>inbox*']);
    s.end();
  });

  it('that finds nothing says so', () => {
    const s = scene(box(3));
    s.readAll();
    s.search('is:starred');
    s.answer();
    expect(s.more()).toEqual(['answer whole: ']);
    s.end();
  });

  it('is not complete where Gmail counts more than the page has, or says "many", or has yet to count', () => {
    const many = Array.from({ length: 7 }, (_, i) => old(30 - i));
    const first = 'answer: 30 29 28 27 26';
    for (const quirks of [{}, { many: 1 }, { oldCount: 1 }]) {
      const s = scene([...box(3), ...many], { page: 5, quirks });
      s.readAll();
      s.search(STARRED);
      s.answer();
      expect(s.more(), JSON.stringify(quirks)).toEqual([first]);
      s.end();
    }
    // (Under its rows a list can say that Trash has more: that is no word that these are all.)
    const s = scene([...box(3), old(20), old(21, { trash: true })], { quirks: { oldCount: 1 } });
    s.readAll();
    s.search(STARRED);
    s.answer();
    expect(s.more()).toEqual(['answer: 20']);
    s.end();
  });

  it('that does not come in time could not be made, and Gmail is back all the same', () => {
    const s = scene([...box(3), old(20)], { quirks: { stalls: 1 } });
    s.readAll();
    s.search(STARRED);
    const ms = s.answer();
    expect(ms).toBeGreaterThanOrEqual(SEARCH_MS);
    expect(ms).toBeLessThan(SEARCH_MS + 200);
    expect(s.more()).toEqual(['answer: ']);
    s.sched.drain();
    expect([s.gmail.onShow, s.gmail.address, s.more()]).toEqual(['home', 'inbox', []]);
    s.end();
  });

  // (An address nothing comes of is said again, and its time counts from the first word: unheard.ts. While Gmail is loading something it is not.)
  it('nor is it waited for any longer where Gmail was loading something of its own nearly all that time', () => {
    const s = scene([...box(3), old(20)], { quirks: { stalls: 1 } });
    s.readAll();
    s.search(STARRED);
    s.gmail.busy(SEARCH_MS - 500);
    const ms = s.answer();
    expect([ms >= SEARCH_MS, ms < SEARCH_MS + 200, s.more()], `after ${ms} ms`).toEqual([true, true, ['answer: ']]);
    s.sched.drain();
    expect([s.gmail.onShow, s.gmail.address]).toEqual(['home', 'inbox']);
    s.end();
  });

  it('is over at once when something else is waited for: an email comes up as fast as from the list', () => {
    const wait = (seed: number, after: number | null): number => {
      const s = scene([...box(3), old(20)], { seed });
      s.readAll();
      if (after !== null) {
        s.search(STARRED);
        s.sched.advance(after);
        s.engine.hurry();
        s.sched.advance(0);
        expect(s.more(), `seed ${seed}`).toEqual(['answer: ']);
      }
      s.engine.open(t(2));
      const ms = s.hears('answer opened 2');
      expect(steps(s.gmail)).toEqual(['inbox', `>${inInbox(t(2))}*`]);
      s.sched.advance(5000);
      expect([s.gmail.opened, s.engine.atHome()]).toEqual([t(2), true]);
      s.end();
      return ms;
    };
    const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    const plain = mean(seeds.map((n) => wait(n, null)));
    expect(Math.abs(mean(seeds.map((n) => wait(n, n * 40))) - plain)).toBeLessThan(150);
  });

  it('is over at once where the user takes Gmail somewhere else, and Gmail stays there', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.search(STARRED);
    s.sched.advance(700);
    s.gmail.visit('sent');
    s.sched.advance(1);
    expect(s.more()).toEqual(['answer: ']);
    s.sched.advance(5000);
    expect([s.gmail.address, s.gmail.onShow, s.engine.atHome()]).toEqual(['sent', 'other', false]);
    s.end();
  });

  it('is not begun where the user has something up: an email, or a view of Gmail\'s own', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.engine.open(t(2));
    s.sched.drain();
    s.more();
    s.search(STARRED);
    s.sched.advance(0);
    expect([s.more(), s.gmail.opened, s.gmail.address]).toEqual([['answer: '], t(2), inInbox(t(2))]);
    s.engine.close();
    s.sched.drain();
    s.gmail.visit('settings/general');
    s.sched.advance(1000);
    s.more();
    s.search(STARRED);
    s.sched.advance(0);
    expect([s.more(), s.gmail.address]).toEqual([['answer: '], 'settings/general']);
    s.end();
  });

  it('waits for a Refresh that is on its way, which comes to its end', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.engine.freshen();
    s.until(() => s.gmail.presses === 2);
    s.search(STARRED);
    s.sched.advance(100);
    expect(s.gmail.address).toBe('inbox');
    s.sched.drain();
    expect(s.more()).toEqual(['rows whole: 3 2 1', 'answer whole: 20']);
    s.end();
  });

  it('is seen by nobody: our screen stands, and nothing is told but its answer', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene([...box(3), old(20)], { seed, quirks: { oddSearch: 1 } });
      s.readAll();
      s.search(STARRED);
      for (let ms = 0; ms < 4000; ms++) {
        s.sched.advance(1);
        expect([s.engine.atHome(), s.engine.showing()], `seed ${seed}, ${ms}ms`).toEqual([true, null]);
      }
      expect(s.more(), `seed ${seed}`).toEqual(['answer whole: 20']);
      s.end();
    }
  });
});

describe('a page of a search that was asked for', () => {
  const many = Array.from({ length: 12 }, (_, i) => old(30 - i));
  const page = (s: ReturnType<typeof scene>): unknown => {
    const ev = s.said.at(-1)!;
    return ev.type === 'rows' && [nums(ev.rows), ev.complete, ev.page];
  };

  it('is read straight from the inbox, with Gmail\'s numbers over it, and Gmail is back on its inbox', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = scene([...box(3), ...many], { page: 5, seed });
      s.readAll();
      for (const [n, rows, to] of [[1, '30 29 28 27 26', 5], [3, '20 19', 12], [2, '25 24 23 22 21', 10]] as const) {
        s.search(STARRED, n);
        s.until(() => s.gmail.address !== 'inbox');
        expect(s.gmail.address).toBe('search/is%3Astarred+-in%3Ainbox' + (n > 1 ? `/p${n}` : ''));
        s.answer();
        expect(page(s), `seed ${seed}, page ${n}`).toEqual([rows, false, { n, to, total: 12, says: '12' }]);
        s.sched.drain();
        expect([s.gmail.onShow, s.gmail.address, s.gmail.history.length]).toEqual(['home', 'inbox', 2]);
      }
      s.end();
    }
  });

  it('says so where Gmail does not count, where there is no such page, and where nothing is found at all', () => {
    const s = scene([...box(3), ...many], { page: 5, quirks: { many: 1 } });
    s.readAll();
    s.search(STARRED, 1);
    s.answer();
    expect(page(s)).toEqual(['30 29 28 27 26', false, { n: 1, to: 5, total: null, says: 'many' }]);
    s.search(STARRED, 4);
    s.answer();
    expect(page(s)).toEqual(['', true, { n: 4, to: 0, total: null, says: '' }]);
    s.search('label:none', 1);
    s.answer();
    expect(page(s)).toEqual(['', true, { n: 1, to: 0, total: 0, says: '' }]);
    s.end();
  });

  it('that shows the first one in its place is none: it is not waited for, nor taken for what it is not', () => {
    const s = scene([...box(3), ...many], { page: 5 });
    s.readAll();
    s.gmail.pageless = true;
    s.search(STARRED, 2);
    expect(s.answer()).toBeLessThan(SEARCH_MS / 2);
    expect(page(s)).toEqual(['', true, { n: 2, to: 0, total: null, says: '' }]);
    s.end();
  });

  it('is not made while the user is about to open an email: that comes up as fast as from the list, and nothing was found', () => {
    const s = scene([...box(3), ...many], { page: 5 });
    s.readAll();
    s.search(STARRED, 2);
    s.sched.advance(300);
    s.engine.hurry();
    expect(s.answer()).toBeLessThan(50);
    expect(page(s)).toEqual(['', false, undefined]);
    s.end();
  });
});

describe('the rows a search found', () => {
  /** What Gmail's own row says that the screen would copy now. */
  const says = (s: ReturnType<typeof scene>, n: number): string | null => s.engine.row(t(n))?.querySelector('.bog')?.textContent ?? null;
  const find = (s: ReturnType<typeof scene>, words = STARRED): void => {
    s.search(words);
    s.sched.drain();
  };

  it('are there to be copied, for mail that is not in the inbox: also when Gmail has long thrown its list away', () => {
    const s = scene([...box(3), old(20, { subject: 'Lunch' })]);
    s.readAll();
    expect([s.engine.row(t(20)), s.engine.rev(t(20))]).toEqual([undefined, 0]);
    find(s, 'lunch');
    const el = s.engine.row(t(20))!;
    expect([says(s, 20), s.engine.rev(t(20)) > 0]).toEqual(['Lunch', true]);
    // Nothing of Gmail's list is held with it.
    expect([el.isConnected, el.parentNode]).toEqual([false, null]);
    s.end();
  });

  it('are other rows only where they say something else', () => {
    const s = scene([...box(3), old(20), old(21)]);
    s.readAll();
    find(s);
    const was = [20, 21].map((n) => [s.engine.row(t(n)), s.engine.rev(t(n))]);
    s.gmail.elsewhere(t(21), { type: 'read', on: true });
    find(s);
    expect([s.engine.row(t(20)), s.engine.rev(t(20))]).toEqual(was[0]);
    expect(s.engine.row(t(21))).not.toBe(was[1]![0]);
    expect(s.engine.rev(t(21))).not.toBe(was[1]![1]);
    expect(s.engine.row(t(21))!.classList.contains('zE')).toBe(false);
    s.end();
  });

  it('never take the place of a row of the inbox, which has buttons', () => {
    const s = scene([m(3), m(2, { starred: true }), m(1), old(20)]);
    s.readAll();
    const [row, rev] = [s.engine.row(t(2)), s.engine.rev(t(2))];
    find(s, 'is:starred');
    expect(s.more()).toEqual(['answer whole: 2 20']);
    expect(s.engine.row(t(2))).toBe(row);
    expect(s.engine.rev(t(2))).toBe(rev);
    // Out of the inbox and found there, it has the row the search found. Back in the inbox, its row there.
    s.gmail.elsewhere(t(2), { type: 'archive' });
    s.gmail.catchUp();
    find(s, 'is:starred');
    expect(s.engine.row(t(2))).not.toBe(row);
    expect(s.engine.rev(t(2))).not.toBe(rev);
    s.gmail.bump(t(2));
    s.gmail.catchUp();
    s.sched.drain();
    expect(s.engine.row(t(2))).toBe(s.gmail.rowEl(t(2)));
    s.end();
  });

  it('are what an archived conversation shows from then on, not its old row of the inbox', () => {
    const s = scene([m(3), m(2, { starred: true }), m(1)]);
    s.readAll();
    s.gmail.elsewhere(t(2), { type: 'archive' });
    s.gmail.catchUp();
    s.sched.drain();
    s.gmail.elsewhere(t(2), { type: 'read', on: true });
    expect(s.engine.row(t(2))!.classList.contains('zE')).toBe(true);
    find(s);
    expect(s.engine.row(t(2))!.classList.contains('zE')).toBe(false);
    s.end();
  });

  it('are kept in bounds, and never fewer than the last search held', () => {
    const many = Array.from({ length: KEPT_FOUND + 60 }, (_, i) => old(1000 + i, { labels: i < KEPT_FOUND + 30 ? ['All'] : ['Few'] }));
    const s = scene([...box(1), ...many]);
    s.readAll();
    const kept = (): number => many.filter((f) => s.engine.row(f.id)).length;
    find(s, 'label:all');
    expect(kept()).toBe(KEPT_FOUND + 30);
    find(s, 'label:few');
    expect(kept()).toBe(KEPT_FOUND + 30);
    expect(many.slice(-30).every((f) => s.engine.row(f.id))).toBe(true);
    find(s, 'is:unread label:none');
    expect(kept()).toBe(KEPT_FOUND);
    // The last ones found are the last to go.
    expect(many.slice(-30).every((f) => s.engine.row(f.id))).toBe(true);
    s.end();
  });

  it('stay as long as they may be on the screen: every page of the one search, and what the other one found last', () => {
    const many = Array.from({ length: KEPT_FOUND + 100 }, (_, i) => old(1000 + i, { labels: i < 5 ? ['Few'] : i < 25 ? ['Some'] : ['All'] }));
    const s = scene([...box(1), ...many], { page: 50 });
    s.readAll();
    const kept = (from: number, to: number): boolean => many.slice(from, to).every((f) => s.engine.row(f.id));
    const page = (words: string, n: number): void => {
      s.search(words, n);
      s.answer();
      s.sched.drain();
    };
    find(s, 'label:few');
    for (let n = 1; n <= 6; n++) page('label:all', n);
    expect([kept(0, 5), kept(25, many.length)]).toEqual([true, true]);
    // Another label's pages: those of the first one are no more than any others now.
    page('label:some', 1);
    expect([kept(0, 25), kept(25, many.length), many.filter((f) => s.engine.row(f.id)).length]).toEqual([true, false, 25 + KEPT_FOUND]);
    s.end();
  });
});

describe("Gmail's search box, as the engine searches", () => {
  const HINT = 'Search mail';
  /** What the box shows whoever looks at it. */
  const shows = (s: ReturnType<typeof scene>): string => {
    const { input } = s.gmail.search;
    const root = s.doc.documentElement;
    return root.hasAttribute('data-tidings-search') && s.doc.activeElement !== input ? JSON.parse(input.parentElement!.style.getPropertyValue('--tidings-search')) : input.value || input.placeholder;
  };

  it('shows the same in every frame, from the search to long after it', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = scene([...box(3), old(20)], { seed });
      s.readAll();
      s.search(STARRED);
      const seen = new Set<string>();
      let wrote = false;
      for (let ms = 0; ms < 5000; ms += 16) {
        s.sched.advance(16);
        seen.add(shows(s));
        wrote ||= s.gmail.search.input.value === STARRED;
      }
      expect([[...seen], wrote], `seed ${seed}`).toEqual([[HINT], true]);
      // And then it is Gmail's alone, and nothing is waited for.
      expect(s.doc.documentElement.hasAttribute('data-tidings-search')).toBe(false);
      s.sched.drain();
      s.end();
    }
  });

  it('is left to whoever is in it: no search begins', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.gmail.search.input.focus();
    s.search(STARRED);
    s.sched.advance(0);
    expect([s.more(), steps(s.gmail)]).toEqual([['answer: '], ['>inbox']]);
    s.end();
  });

  it('ends the search for whoever comes into it, who finds it as it was', () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.search(STARRED);
    s.sched.advance(300);
    expect(s.gmail.search.input.value).toBe(STARRED);
    s.gmail.search.input.focus();
    expect([shows(s), s.more(), s.gmail.address]).toEqual([HINT, ['answer: '], 'inbox']);
    s.gmail.search.input.value = 'lun';
    s.gmail.search.input.dispatchEvent(new s.doc.defaultView!.Event('input', { bubbles: true }));
    s.sched.advance(3000);
    expect([s.gmail.search.input.value, s.gmail.onShow, s.doc.activeElement === s.gmail.search.input]).toEqual(['lun', 'home', true]);
    s.end();
  });

  it("is Gmail's again at once where the user goes to a search of their own", () => {
    const s = scene([...box(3), old(20)]);
    s.readAll();
    s.search(STARRED);
    s.sched.advance(300);
    s.gmail.visit('search/lunch');
    s.sched.advance(200);
    expect([shows(s), s.engine.atHome()]).toEqual(['lunch', true]);
    s.sched.advance(4000);
    expect([shows(s), s.engine.atHome(), s.more()]).toEqual(['lunch', false, ['answer: ']]);
    s.end();
  });
});

describe('an email that is not in the inbox', () => {
  const outOf = (id: ThreadId): string => 'all/' + longId(id);
  const inbox = (): Facts[] => [...box(3), old(20), old(21, { trash: true, starred: false })];

  it('opens for the user under the address of all mail: our screen stands, and Esc brings the list back', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene(inbox(), { seed });
      s.readAll();
      s.open(20);
      while (!s.said.some((ev) => short(ev) === 'answer opened 20')) {
        s.sched.advance(1);
        expect(s.engine.atHome(), `seed ${seed}`).toBe(true);
      }
      expect([s.engine.showing(), s.engine.atHome(), s.gmail.opened, s.gmail.address]).toEqual([t(20), true, t(20), outOf(t(20))]);
      // One step more, however it is read on: to another one, to one of the inbox, and back.
      expect(steps(s.gmail)).toEqual(['inbox', `>${outOf(t(20))}*`]);
      for (const n of [21, 2, 20]) {
        s.open(n);
        s.hears(`answer opened ${n}`);
      }
      s.sched.drain();
      expect(steps(s.gmail)).toEqual(['inbox', `>${outOf(t(20))}*`]);
      s.more();
      s.engine.close();
      const ms = s.hears('answer opened none');
      expect(ms).toBeLessThan(400);
      expect([s.gmail.onShow, s.engine.showing(), steps(s.gmail)]).toEqual(['home', null, ['inbox', '>inbox*']]);
      s.sched.drain();
      // (The one of the inbox that was read on the way may turn read in the list.)
      expect(s.more().filter((x) => !/^(page|news)/.test(x)), `seed ${seed}`).toEqual(['answer opened none', 'rows whole: 3 2 1']);
      s.end();
    }
  });

  it("is left with the browser's Back, which leads to the list, and is there again with Forward", () => {
    const s = scene(inbox());
    s.readAll();
    s.open(20);
    s.hears('answer opened 20');
    s.sched.drain();
    s.more();
    s.gmail.browserBack();
    s.sched.advance(1);
    expect(s.more()).toEqual(['left']);
    s.sched.advance(1000);
    expect([s.gmail.onShow, s.engine.atHome()]).toEqual(['home', true]);
    s.more();
    s.gmail.browserForward();
    s.hears('entered 20');
    expect([s.engine.showing(), s.engine.atHome()]).toEqual([t(20), true]);
    s.end();
  });

  it('is what the engine never had a row of, or knows to have left the inbox. One Gmail brings back into the inbox opens there', () => {
    const s = scene(inbox());
    s.readAll();
    // Archived here: the row of the inbox's is still known.
    s.engine.act(1, { type: 'archive' }, [t(2)], 9);
    s.sched.drain();
    expect(s.engine.row(t(2))).toBeDefined();
    s.open(2);
    s.hears('answer opened 2');
    expect(s.gmail.address).toBe(outOf(t(2)));
    s.engine.close();
    s.hears('answer opened none');
    s.engine.act(2, { type: 'archive' }, [t(3)], 9);
    s.hears('acked');
    s.engine.undo(3, 2);
    s.hears('told');
    s.open(3);
    s.hears('answer opened 3');
    expect(s.gmail.address).toBe(inInbox(t(3)));
    s.end();
  });

  it("is not taken for one the user reads in Gmail's own list of all mail", () => {
    const s = scene(inbox());
    s.readAll();
    s.gmail.visit('all');
    s.sched.advance(1000);
    s.gmail.visit(outOf(t(20)));
    s.sched.advance(2000);
    expect([s.engine.atHome(), s.engine.showing(), s.more()]).toEqual([false, null, []]);
    s.gmail.visit('all');
    s.sched.advance(3000);
    expect([s.gmail.address, s.engine.atHome()]).toEqual(['all', false]);
    s.end();
  });

  it("comes up over an email the user had opened in Gmail itself, and is not mistaken for one of Gmail's own list later on", () => {
    const s = scene(inbox());
    s.readAll();
    s.gmail.visit(inInbox(t(3)));
    s.hears('entered 3');
    s.open(20);
    s.hears('answer opened 20');
    // Over Gmail's step: that one is none of ours, and the email is known by its address.
    expect(steps(s.gmail)).toEqual(['inbox', `>${outOf(t(20))}`]);
    expect([s.engine.atHome(), s.engine.showing()]).toEqual([true, t(20)]);
    s.engine.close();
    s.hears('answer opened none');
    s.gmail.visit('all');
    s.sched.advance(1000);
    s.gmail.visit(outOf(t(20)));
    s.sched.advance(2000);
    expect([s.engine.atHome(), s.engine.showing(), s.gmail.address]).toEqual([false, null, outOf(t(20))]);
    s.end();
  });

  it('is left for the list the user came from, where Gmail goes to all mail by itself: from its Back button, and after a change to it', () => {
    const lines = new Set<string>();
    for (let seed = 1; seed <= 16; seed++) {
      const s = scene(inbox(), { seed });
      s.readAll();
      s.open(20);
      s.hears('answer opened 20');
      s.sched.advance(4000);
      s.more();
      const press = (act: string): void => {
        const b = s.doc.querySelector(`div.aeH [act="${act}"]`)!;
        for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new (s.doc.defaultView! as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent(type, { bubbles: true }));
      };
      // Gmail's own Back, and its own Delete.
      press(seed % 2 ? '19' : '10');
      s.until(() => s.gmail.address !== outOf(t(20)));
      // (The engine hears of a change of address in the next task, and the screen after it.)
      s.sched.advance(0);
      // The reading is over from the moment Gmail's address says so, not when the list is in. With Delete it is the
      // core's to end, and it was told of that at the press.
      expect(s.said.filter((ev) => ev.type === (seed % 2 ? 'left' : 'theirs')).length, `seed ${seed}`).toBe(1);
      for (let ms = 0; ms < 1500; ms++) {
        expect(s.engine.atHome(), `seed ${seed}, ${ms}ms`).toBe(true);
        s.sched.advance(1);
      }
      expect([s.gmail.onShow, s.gmail.address, s.engine.showing()], `seed ${seed}`).toEqual(['home', 'inbox', null]);
      lines.add(`${seed % 2 ? 'Back' : 'Delete'}: ${s.more().filter((x) => x === 'left' || x === 'opened none').join()}`);
      // The browser's Back does not lead to it.
      expect(new Set(s.gmail.history.slice(0, s.gmail.step + 1).map((h) => h.hash)), `seed ${seed}`).toEqual(new Set(['inbox']));
      s.end();
    }
    expect([...lines].sort()).toEqual(['Back: left', 'Delete: opened none']);
  });

  it('is deleted, or marked unread, by a key of ours like any other, and Gmail is on its inbox after it', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const s = scene(inbox(), { seed });
      s.readAll();
      s.open(20);
      s.hears('answer opened 20');
      s.sched.advance(4000);
      s.more();
      const op = seed % 2 ? ({ type: 'trash' } as const) : ({ type: 'read', on: false } as const);
      s.gmail.cmd = 1;
      s.engine.act(1, op, [t(20)], 9);
      s.sched.advance(6000);
      expect(s.more(), `seed ${seed}`).toEqual(expect.arrayContaining(['told', 'acked', 'opened none']));
      expect(s.said.filter((ev) => ev.type === 'left')).toEqual([]);
      expect([s.gmail.onShow, s.gmail.address, s.engine.atHome()], `seed ${seed}`).toEqual(['home', 'inbox', true]);
      expect(s.gmail.box.get(t(20))).toMatchObject(op.type === 'trash' ? { trash: true } : { unread: true });
      s.end();
    }
  });

  it('that Gmail does not know, or does not show, is answered with none, and Gmail is on its inbox', () => {
    const s = scene(inbox(), { quirks: { refused: 1 } });
    s.readAll();
    s.open(20);
    s.hears('answer opened none');
    s.sched.advance(1000);
    expect([s.gmail.onShow, s.gmail.address, s.engine.atHome()]).toEqual(['home', 'inbox', true]);
    s.end();
    // For an id it does not know at all Gmail goes to its list of all mail.
    for (let seed = 1; seed <= 12; seed++) {
      const s = scene(inbox(), { seed });
      s.readAll();
      s.open(424242);
      expect(s.hears('answer opened none'), `seed ${seed}`).toBeLessThan(800);
      // (That is nobody's leaving: another email may be wanted by now.)
      expect(s.more()).toEqual(['answer opened none']);
      expect([s.gmail.onShow, s.gmail.address, s.engine.atHome()]).toEqual(['home', 'inbox', true]);
      s.end();
    }
  });
});

describe('a search whose list comes in the moment Gmail has blinked a star off', () => {
  it('has the star: that list is read once, and by the row the star would be gone from our screen', () => {
    /** When the list was read, ms after Gmail was told of the star, and whether the mail has one there. */
    const read: [number, boolean][] = [];
    for (let gap = 700; gap <= 1_000; gap += 20) {
      const s = scene(box(3), { page: 5 });
      s.readAll();
      // (The first search of a tab takes longer.)
      s.search('is:starred');
      s.answer();
      s.sched.advance(1_000);
      s.engine.act(1, { type: 'star', on: true }, [t(2)], 50);
      s.until(() => s.said.some((ev) => ev.type === 'told'));
      const told = s.sched.now;
      s.sched.advance(gap);
      const { list } = s.search('in:inbox');
      s.answer();
      const answer = s.said.findLast((ev) => ev.type === 'rows' && ev.list === list);
      read.push([s.sched.now - told, answer?.type === 'rows' && answer.rows.find((r) => r.id === t(2))!.starred]);
      s.end();
    }
    expect(read.filter(([ms]) => ms > 2_100 && ms < 2_165).length, 'some came in that moment').toBeGreaterThan(0);
    expect(read.filter(([, on]) => !on)).toEqual([]);
  });
});
