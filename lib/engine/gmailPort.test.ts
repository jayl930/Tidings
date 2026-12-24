/**
 * The engine against Gmail's page as it was looked up live, scene by
 * scene: what it tells the core, what it makes Gmail do, and what it
 * leaves alone. The page is lib/fakepage's, with the changes from outside
 * reaching the list only when the scene says so (`catchUp`), so that each
 * scene runs the same every time.
 *
 * What the engine says is written here in short: "page" (the first page as
 * Gmail has it), "rows" (a page just loaded), "answer" (the answer to a
 * read), each with "whole" when it is the whole inbox, then "news",
 * "gone", "opened", "left", "stale". Conversations go by their numbers.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { gmailLongId, legacyOf, NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted, pageWorld, type PageWorld, type PageWorldOptions } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { showsLoading } from './dom';
import { DOUBT_MS, GmailPort, LOOK_MS, MAX_PAGES, MAX_RETRIES, OPEN_MS, PAGE_MS, REFRESH_MS, RETRY_MS, START_MS } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
/** An inbox of `n` conversations, the newest (the highest number) first. */
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));
const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace('thread-f:', '')).join(' ');

const short = (ev: PortEvent): string => {
  switch (ev.type) {
    case 'rows':
      return `${ev.asked ? 'answer' : 'rows'}${ev.complete ? ' whole' : ''}: ${nums(ev.rows.map((r) => r.id))}`;
    case 'page':
      return `page${ev.complete ? ' whole' : ''}: ${nums(ev.rows.map((r) => r.id))}`;
    case 'news':
      return `news: ${nums(ev.rows.map((r) => r.id))}`;
    case 'gone':
      return `gone: ${nums(ev.ids)}`;
    case 'opened':
      return `${ev.asked ? 'answer ' : ''}opened ${ev.id === null ? 'none' : nums([ev.id])}`;
    case 'left':
    case 'stale':
      return ev.type;
    default:
      return `${ev.type} ${ev.cmd}`;
  }
};

interface Options {
  seed?: number;
  quirks?: Partial<Quirks>;
  /** Rows of the inbox on one page of Gmail's. */
  page?: number;
  /** The address the tab is opened on. */
  at?: string;
  /** Gmail's page does not load until the scene says so (`gmail.start()`). */
  unstarted?: boolean;
}

/** The engine alone on the page: the scene asks of it what the runner would, and hears what it says. */
function bare(mails: readonly Facts[], o: Options = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page, o.at);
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
  if (!o.unstarted) gmail.start();
  engine.start();
  let from = 0;
  const b = {
    sched,
    gmail,
    engine,
    said,
    /** Everything said so far, in short. */
    log: () => said.map(short),
    /** What was said since this was last asked. */
    more: () => said.slice(from, (from = said.length)).map(short),
    /** Read the whole inbox, as the runner asks for it. */
    read: () => engine.read(INBOX, ++stamp),
    /** From now on whoever listens does `fn` with each thing said. */
    hear(fn: ((ev: PortEvent) => void) | null) {
      heard = fn;
    },
    /** Time passes until `is` holds. */
    until(is: () => boolean, limit = 120_000) {
      for (let ms = 0; !is(); ms += 5) {
        if (ms > limit) throw new Error('it never came to that');
        sched.advance(5);
      }
    },
    /** Time passes until the engine has said `what`. */
    hears(what: string, limit = 120_000) {
      const had = said.length;
      b.until(() => said.slice(had).some((ev) => short(ev) === what), limit);
    },
    /** The inbox is read, and everything comes to rest. */
    readAll() {
      b.read();
      sched.drain();
    },
    end() {
      engine.stop();
      gmail.dispose();
    },
  };
  return b;
}

/** The whole of it on the page (core, runner, engine), read and at rest, with nothing reaching the list by itself. */
const full = (mails: readonly Facts[], o: PageWorldOptions = {}): PageWorld => pageStarted(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
const log = (w: PageWorld): string[] => w.said.map(short);
const steps = (gmail: TestPage): string[] => gmail.history.map((h, i) => (i === gmail.step ? '>' : '') + h.hash + (h.ours ? '*' : ''));
const addressOf = (id: ThreadId): string => 'inbox/' + longId(id);
/** Gmail's rows and its count move a moment apart, in either order: a page told before its count caught up is left out. */
const calm = (lines: string[]): string[] => lines.filter((x, i) => !(x.startsWith('page: ') && lines.slice(i + 1).includes(x.replace('page: ', 'page whole: '))));

describe('when Gmail comes up', () => {
  it('tells the first page as Gmail has it, before anything is asked of Gmail', () => {
    const b = bare(box(3));
    b.sched.advance(2000);
    expect(b.log()).toEqual(['page whole: 3 2 1']);
    expect(b.said[0]).toMatchObject({ type: 'page', list: INBOX, stamp: 0 });
    expect(b.gmail.presses).toBe(0);
    // Left alone, nothing more comes of it.
    b.sched.advance(60_000);
    expect(b.log()).toEqual(['page whole: 3 2 1']);
    expect(b.sched.pending()).toBe(0);
    b.end();
  });

  it('reads an inbox of one page: Refresh once, and the rows are the whole inbox as of the read', () => {
    const b = bare(box(3));
    b.read();
    b.sched.drain();
    expect(b.log()).toEqual(['page whole: 3 2 1', 'answer whole: 3 2 1']);
    expect(b.said[1]).toMatchObject({ type: 'rows', list: INBOX, stamp: 1, asked: true, complete: true });
    expect(b.gmail.presses).toBe(1);
    expect(steps(b.gmail)).toEqual(['>inbox']);
    b.end();
  });

  it('tells every fact of a row', () => {
    const f = m(2, { unread: false, starred: true, star: 'red-bang', important: true, attachment: true, labels: ['Work', 'Projects/Alpha'], labelColors: { Work: '#16a765', 'Projects/Alpha': '#ddd' }, senders: ['Ann Lee', 'Bo'], subject: 'Lunch & plans' });
    const b = bare([m(3), f, m(1)]);
    b.readAll();
    const answer = b.said.find((ev) => ev.type === 'rows' && ev.asked);
    expect(answer).toMatchObject({ rows: [m(3), f, m(1)].map((x) => ({ ...x, star: x.star ?? null })) });
    b.end();
  });

  it('reads an empty inbox as empty, and whole', () => {
    const b = bare([]);
    b.readAll();
    expect(b.log()).toEqual(['page whole: ', 'answer whole: ']);
    expect(b.engine.broken).toBe(false);
    b.end();
  });

  it('leaves mail that is not in the inbox out of it', () => {
    const b = bare([m(3), m(2, { inbox: false }), m(1)]);
    b.readAll();
    expect(b.log()).toEqual(['page whole: 3 1', 'answer whole: 3 1']);
    b.end();
  });

  it('goes to the list by itself when the tab was opened on an email, and says the reader was left', () => {
    const b = bare(box(3), { at: addressOf(t(2)) });
    b.sched.advance(3000);
    // Nothing of the inbox is in the page: only the email.
    expect(b.log()).toEqual(['opened 2']);
    b.readAll();
    expect(b.more()).toEqual(['opened 2', 'page whole: 3 2 1', 'opened none', 'answer whole: 3 2 1']);
    // The step the tab was opened on is written over: the history is as long as it was.
    expect(steps(b.gmail)).toEqual(['>inbox']);
    b.end();
  });

  it('closes an email the tab was opened on, with the core in it, and reads the inbox', () => {
    const w = pageWorld(box(3), { at: addressOf(t(2)), quirks: { bySelf: 0 } });
    w.runner.refresh();
    w.sched.drain();
    expect(w.gmail.opened).toBeNull();
    expect(w.core.view.open).toBeNull();
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('gives a read up when Gmail does not come, says so, and reads when Gmail does come', () => {
    const b = bare(box(3), { unstarted: true });
    b.read();
    b.sched.advance(START_MS - 1000);
    expect(b.log()).toEqual([]);
    b.sched.advance(2000);
    expect(b.log()).toEqual(['answer: ']);
    expect(b.engine.broken).toBe(true);
    b.sched.advance(120_000);
    expect(b.log()).toEqual(['answer: ']);
    // Gmail is there after all: its first page goes to the screen, and the inbox is to be read.
    b.gmail.start();
    b.sched.advance(2000);
    expect(b.more()).toEqual(['answer: ', 'page whole: 3 2 1', 'stale']);
    b.readAll();
    expect(b.more()).toEqual(['answer whole: 3 2 1']);
    expect(b.engine.broken).toBe(false);
    b.end();
  });

  it('knows the inbox for what it is though the user left it the moment it came up', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = bare(box(3), { seed });
      // Gmail's first view comes on show, and within the same moment the user is off to another list.
      b.until(() => !!b.gmail.doc.querySelector('[role="main"]'));
      b.gmail.visit('sent');
      b.sched.advance(3000);
      b.gmail.visit('inbox');
      b.readAll();
      expect(b.log().at(-1), `seed ${seed}`).toBe('answer whole: 3 2 1');
      b.end();
    }
  });

  it('reads the inbox as soon as Refresh is there to be pressed again (rows were ticked when it was asked)', () => {
    const b = bare(box(3));
    b.sched.advance(2000);
    // Gmail puts its Refresh away while rows of the list are ticked.
    const group = b.gmail.doc.querySelector<HTMLElement>('[role="main"] .G-Ni')!;
    group.style.display = 'none';
    b.read();
    b.sched.advance(1000);
    expect(b.more()).toEqual(['page whole: 3 2 1', 'answer: ']);
    expect(b.engine.broken).toBe(true);
    // The ticks are taken off: Gmail draws its toolbar again.
    group.style.display = '';
    b.gmail.catchUp();
    b.sched.advance(50);
    expect(b.more()).toEqual(['stale']);
    b.readAll();
    expect(b.more()).toEqual(['answer whole: 3 2 1']);
    expect(b.engine.broken).toBe(false);
    // And that was that: it is not read once more for it later.
    b.sched.advance(600_000);
    expect(b.more()).toEqual([]);
    b.end();
  });

  it('says that Gmail is not as it knows it when there is no Refresh to press, and tries again later', () => {
    const b = bare(box(3));
    b.sched.advance(2000);
    const button = b.gmail.doc.querySelector('[act="20"]')!;
    button.setAttribute('act', '21');
    b.read();
    b.sched.advance(1000);
    expect(b.more()).toEqual(['page whole: 3 2 1', 'answer: ']);
    expect(b.engine.broken).toBe(true);
    expect(b.gmail.presses).toBe(0);
    // Refresh is there again (rows were ticked, say): the next try reads.
    button.setAttribute('act', '20');
    b.sched.advance(RETRY_MS);
    expect(b.more()).toEqual(['stale']);
    b.readAll();
    expect(b.more()).toEqual(['answer whole: 3 2 1']);
    expect(b.engine.broken).toBe(false);
    b.end();
  });
});

describe('an inbox of several pages', () => {
  it('is read page by page: each page goes to the screen as it comes, and the answer is all of them in order', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    expect(b.log()).toEqual(['page: 8 7 6', 'rows: 8 7 6', 'news: 5 4 3', 'news: 2 1', 'answer whole: 8 7 6 5 4 3 2 1']);
    // Refresh at the start, and once more at the end: the first page as it is when all are read.
    expect(b.gmail.presses).toBe(2);
    // Gmail's list is back on the first page, and the tab's history is as long as it was.
    expect(steps(b.gmail)).toEqual(['>inbox']);
    expect(b.engine.near([t(8), t(6)])).toBe(true);
    b.end();
  });

  it('whose last page is full is read to its end', () => {
    const b = bare(box(6), { page: 3 });
    b.readAll();
    expect(b.log()).toEqual(['page: 6 5 4', 'rows: 6 5 4', 'news: 3 2 1', 'answer whole: 6 5 4 3 2 1']);
    b.end();
  });

  it('is gone through once more when mail came in meanwhile', () => {
    const b = bare(box(8), { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    b.gmail.arrive(m(9));
    b.sched.drain();
    expect(b.log()).toEqual([
      'page: 8 7 6',
      'rows: 8 7 6',
      'news: 5 4 3',
      // The third page begins one row earlier by now: a row is read twice, none is missed.
      'news: 3 2 1',
      // Back on the first page, fresh: the new mail is there.
      'page: 9 8 7',
      'news: 9',
      'news: 6 5 4',
      'news: 3 2 1',
      'answer whole: 9 8 7 6 5 4 3 2 1',
    ]);
    expect(b.gmail.presses).toBe(3);
    b.end();
  });

  it('does not miss the row that moved up to a page already read when mail left meanwhile', () => {
    const b = bare(box(8), { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    // 7 is archived somewhere else: 2 moves up from the third page to the second, which was read already.
    b.gmail.elsewhere(t(7), { type: 'archive' });
    b.sched.drain();
    expect(b.log()).toEqual([
      'page: 8 7 6',
      'rows: 8 7 6',
      'news: 5 4 3',
      'news: 1',
      'page: 8 6 5',
      'news: 5',
      'gone: 7',
      'news: 4 3 2',
      'news: 1',
      'answer whole: 8 6 5 4 3 2 1',
    ]);
    b.end();
  });

  it('does not take a conversation that left a page already read for one that is still there', () => {
    const b = bare(box(8), { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    // 4 is archived somewhere else once its page was read, and 2 moves up into that page: the pages read
    // still add up to Gmail's count, with 4 in them and 2 not.
    b.gmail.elsewhere(t(4), { type: 'archive' });
    b.sched.drain();
    expect(b.log()).toEqual(['page: 8 7 6', 'rows: 8 7 6', 'news: 5 4 3', 'news: 1', 'news: 5 3 2', 'news: 1', 'answer whole: 8 7 6 5 3 2 1']);
    expect(b.engine.row(t(4))).toBeUndefined();
    b.end();
  });

  it('that will not hold still is told as not read in full, and read again a little later', () => {
    const b = bare(box(8), { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    b.gmail.arrive(m(9));
    b.hears('news: 6 5 4');
    b.gmail.arrive(m(10));
    b.sched.advance(RETRY_MS - 1);
    const answer = b.said.find((ev) => ev.type === 'rows' && ev.asked)!;
    expect(answer).toMatchObject({ complete: false });
    expect(b.log()).not.toContain('stale');
    b.until(() => b.log().includes('stale'), RETRY_MS);
    b.more();
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 10 9 8 7 6 5 4 3 2 1');
    // Read in full, nothing more is asked for.
    b.sched.advance(120_000);
    expect(b.more()).toEqual([]);
    b.end();
  });

  it('whose further pages do not come is told as not read in full, tried again three times, and then left until asked', () => {
    const b = bare(box(8), { page: 3, quirks: { stalls: 1 } });
    b.read();
    b.sched.advance(PAGE_MS + 5000);
    expect(b.log()).toEqual(['page: 8 7 6', 'rows: 8 7 6', 'answer: 8 7 6']);
    expect(b.engine.broken).toBe(false);
    for (let i = 0; i < MAX_RETRIES; i++) {
      b.until(() => b.more().includes('stale'), RETRY_MS << (i + 1));
      b.read();
      b.hears('answer: 8 7 6');
    }
    b.sched.advance(600_000);
    expect(b.log().filter((x) => x === 'stale').length).toBe(MAX_RETRIES);
    // Gmail's pages come again, and the tab is looked at again.
    b.gmail.quirks.stalls = 0;
    b.more();
    b.engine.freshen();
    b.sched.advance(100);
    expect(b.more()).toEqual(['stale']);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 8 7 6 5 4 3 2 1');
    b.end();
  });

  it('is cut short when the user sends Gmail somewhere else, and read again when Gmail is back', () => {
    // Two conversations that are not in the inbox show in Gmail's other lists.
    const b = bare([...box(8), m(21, { inbox: false }), m(20, { inbox: false })], { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    b.gmail.visit('sent');
    b.sched.advance(5000);
    expect(b.log()).toEqual(['page: 8 7 6', 'rows: 8 7 6', 'news: 5 4 3', 'answer: 8 7 6 5 4 3']);
    b.sched.advance(60_000);
    expect(b.gmail.address).toBe('sent');
    b.more();
    b.gmail.visit('inbox');
    b.sched.advance(1000);
    expect(b.more()).toEqual(['stale']);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 8 7 6 5 4 3 2 1');
    // Nothing of the other list was ever told as the inbox's.
    for (const ev of b.said) expect(JSON.stringify(ev)).not.toMatch(/thread-f:2[01]/);
    b.end();
  });

  it('is not read while Gmail shows something else: the read waits there, and goes on when the inbox is back', () => {
    const b = bare(box(3));
    b.sched.advance(2000);
    b.gmail.visit('settings/general');
    b.sched.advance(1000);
    b.more();
    b.read();
    b.sched.advance(START_MS * 3);
    expect(b.more()).toEqual([]);
    expect(steps(b.gmail)).toEqual(['inbox', '>settings/general']);
    // It does not keep looking meanwhile, however long the user stays there: Gmail's address moving tells itself.
    expect(b.sched.pending()).toBe(1);
    b.gmail.visit('inbox');
    b.sched.drain();
    expect(b.more()).toEqual(['answer whole: 3 2 1']);
    b.end();
  });

  it(`is gone through for ${MAX_PAGES} pages and no further: told as not read in full, and not tried again`, () => {
    const b = bare(box(MAX_PAGES + 2), { page: 1 });
    b.readAll();
    const answer = b.said.find((ev) => ev.type === 'rows' && ev.asked)!;
    expect(answer).toMatchObject({ complete: false });
    expect((answer as Extract<PortEvent, { type: 'rows' }>).rows.length).toBe(MAX_PAGES);
    // Gone through once: a second time would tell no more.
    expect(b.gmail.presses).toBe(2);
    b.sched.advance(600_000);
    expect(b.log()).not.toContain('stale');
    expect(b.gmail.address).toBe('inbox');
    b.end();
  });

  it('shows a further page with the count Gmail had before a mail left: the read still comes out whole', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = bare(box(9), { page: 3, seed, quirks: { oldCount: 1 } });
      b.read();
      b.hears('rows: 9 8 7');
      b.gmail.elsewhere(t(1), { type: 'archive' });
      b.sched.drain();
      expect(b.log().at(-1), `seed ${seed}`).toBe('answer whole: 9 8 7 6 5 4 3 2');
      b.end();
    }
  });
});

describe("Gmail's Refresh", () => {
  it('is not pressed while Gmail is loading something: a press then would be ignored', () => {
    const b = bare(box(3));
    b.sched.advance(2000);
    const notice = b.gmail.doc.querySelector('body > div.vY')!;
    const up: boolean[] = [];
    b.gmail.doc.querySelector('[act="20"]')!.addEventListener('mousedown', () => up.push(showsLoading(notice.getAttribute('class'))));
    b.gmail.busy(800);
    b.read();
    b.sched.advance(700);
    expect(b.gmail.presses).toBe(0);
    b.sched.drain();
    expect(up).toEqual([false]);
    expect(b.gmail.presses).toBe(1);
    expect(b.log()).toEqual(['page whole: 3 2 1', 'answer whole: 3 2 1']);
    b.end();
  });

  it('that Gmail does not take is not waited for longer than it could take: nothing is told as fresh, and it is pressed again later', () => {
    const b = bare(box(3), { quirks: { deaf: 1 } });
    b.sched.advance(2000);
    b.gmail.arrive(m(4));
    b.read();
    b.sched.advance(REFRESH_MS + 200);
    expect(b.log()).toEqual(['page whole: 3 2 1', 'answer: ']);
    expect(b.engine.broken).toBe(false);
    b.sched.advance(RETRY_MS - 1000);
    expect(b.log()).not.toContain('stale');
    b.gmail.quirks.deaf = 0;
    b.sched.advance(1000);
    expect(b.more().at(-1)).toBe('stale');
    b.readAll();
    expect(b.more()).toEqual(['page whole: 4 3 2 1', 'news: 4', 'answer whole: 4 3 2 1']);
    b.end();
  });

  it('is pressed by the engine itself once the reader is left: the kept list is not kept up to date', () => {
    const w = full(box(3));
    w.core.open(t(2));
    w.sched.drain();
    expect(w.gmail.opened).toBe(t(2));
    const presses = w.gmail.presses;
    // While the email is up the kept list does not change, whatever happens.
    w.gmail.elsewhere(t(1), { type: 'archive' });
    w.gmail.arrive(m(4));
    w.sched.advance(30_000);
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    w.core.close();
    w.sched.drain();
    expect(w.gmail.presses).toBe(presses + 1);
    expect(log(w).at(-1)).toBe('rows whole: 4 3 2');
    expect(w.core.rows()).toEqual([t(4), t(3), t(2)]);
    expect(w.core.facts(t(2))?.unread).toBe(false);
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('brings the first page up to date when asked to (the tab is looked at again)', () => {
    const w = full(box(3));
    const presses = w.gmail.presses;
    w.gmail.arrive(m(4));
    w.gmail.elsewhere(t(2), { type: 'read', on: true });
    w.sched.advance(30_000);
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    w.engine.freshen();
    w.sched.drain();
    expect(w.gmail.presses).toBe(presses + 1);
    expect(w.core.rows()).toEqual([t(4), t(3), t(2), t(1)]);
    expect(w.core.facts(t(2))?.unread).toBe(false);
    const last = w.said.at(-1)!;
    expect(short(last)).toBe('rows whole: 4 3 2 1');
    // The rows carry a stamp of their own, taken when Refresh was pressed.
    expect(last).toMatchObject({ asked: false, stamp: expect.any(Number) });
    expect((last as Extract<PortEvent, { type: 'rows' }>).stamp).toBeGreaterThan(0);
    w.dispose();
  });

  it('that cannot be pressed when it is wanted (rows are ticked) is pressed once it can be', () => {
    const w = full(box(3));
    const presses = w.gmail.presses;
    const group = w.gmail.doc.querySelector<HTMLElement>('[role="main"] .G-Ni')!;
    group.style.display = 'none';
    w.gmail.arrive(m(4));
    w.engine.freshen();
    w.sched.advance(30_000);
    expect(w.gmail.presses).toBe(presses);
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    group.style.display = '';
    w.gmail.elsewhere(t(1), { type: 'star', on: true });
    w.gmail.catchUp();
    w.sched.drain();
    expect(w.gmail.presses).toBe(presses + 1);
    expect(w.core.rows()).toEqual([t(4), t(3), t(2), t(1)]);
    w.dispose();
  });

  it('is asked for twice at once and pressed once', () => {
    const w = full(box(3));
    const presses = w.gmail.presses;
    w.engine.freshen();
    w.engine.freshen();
    w.sched.advance(300);
    w.engine.freshen();
    w.sched.drain();
    // The one that was asked for while the first was on its way is made after it.
    expect(w.gmail.presses).toBe(presses + 2);
    w.dispose();
  });

  it('has the whole inbox read again when asked to while it is not known in full', () => {
    const b = bare(box(8), { page: 3, quirks: { stalls: 1 } });
    b.read();
    b.hears('answer: 8 7 6');
    b.more();
    b.engine.freshen();
    b.sched.advance(100);
    expect(b.more()).toEqual(['stale']);
    b.end();
  });

  it('that was pressed just before an email was asked for still counts when the email does not come', () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.hears('answer opened 2');
    b.engine.close();
    b.hears('answer opened none');
    b.more();
    // Back on the list the engine presses Refresh; mail has come in, and the next email asked for does not come up.
    b.gmail.arrive(m(4));
    b.gmail.quirks.refused = 1;
    b.sched.advance(50);
    const presses = b.gmail.presses;
    b.engine.open(t(3));
    b.sched.advance(3000);
    expect(b.gmail.presses).toBe(presses);
    expect(calm(b.more())).toEqual(['news: 4', 'page whole: 4 3 2 1', 'rows whole: 4 3 2 1'].sort());
    b.sched.advance(OPEN_MS);
    // Given up, and the list is brought up to date once more.
    expect(b.more()).toEqual(['answer opened none', 'rows whole: 4 3 2 1']);
    expect(b.gmail.address).toBe('inbox');
    b.end();
  });
});

describe('what Gmail draws by itself', () => {
  /** Each scene with Gmail's rows and its count coming in either order, a moment apart or together. */
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  it('is told as it is drawn: new mail at the top', () => {
    for (const seed of SEEDS) {
      const w = full(box(3), { seed });
      const said = w.said.length;
      const presses = w.gmail.presses;
      w.gmail.arrive(m(4));
      w.gmail.catchUp();
      w.sched.drain();
      expect(calm(log(w).slice(said)).sort(), `seed ${seed}`).toEqual(['news: 4', 'page whole: 4 3 2 1']);
      expect(w.core.rows()).toEqual([t(4), t(3), t(2), t(1)]);
      expect(w.gmail.presses).toBe(presses);
      w.dispose();
    }
  });

  it('is told as it is drawn: a row that says something else', () => {
    for (const seed of SEEDS) {
      const w = full(box(3), { seed });
      const said = w.said.length;
      w.gmail.elsewhere(t(2), { type: 'read', on: true });
      w.gmail.catchUp();
      w.sched.drain();
      expect(log(w).slice(said), `seed ${seed}`).toEqual(['page whole: 3 2 1', 'news: 2']);
      expect(w.core.facts(t(2))?.unread).toBe(false);
      w.dispose();
    }
  });

  it('is told as it is drawn: a conversation taken out of an inbox that is all on the page', () => {
    for (const seed of SEEDS) {
      const w = full(box(3), { seed });
      const said = w.said.length;
      w.gmail.elsewhere(t(1), { type: 'archive' });
      w.gmail.catchUp();
      // Until Gmail's count has caught up there is no telling where the last row went: it stays on our screen for that moment.
      w.sched.drain();
      expect(calm(log(w).slice(said)), `seed ${seed}`).toEqual(['page whole: 3 2', 'gone: 1']);
      expect(w.core.rows()).toEqual([t(3), t(2)]);
      w.dispose();
    }
  });

  it('is told as it is drawn: a conversation taken out of the middle of an inbox that is all on the page', () => {
    for (const seed of SEEDS) {
      const w = full(box(3), { seed });
      const said = w.said.length;
      w.gmail.elsewhere(t(2), { type: 'archive' });
      w.gmail.catchUp();
      w.sched.drain();
      expect(calm(log(w).slice(said)).sort(), `seed ${seed}`).toEqual(['gone: 2', 'page whole: 3 1']);
      expect(w.core.rows()).toEqual([t(3), t(1)]);
      w.dispose();
    }
  });

  it('is told as it is drawn: a conversation taken out of the middle of the first page of several', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(8), { page: 3, seed });
      b.readAll();
      b.more();
      b.gmail.elsewhere(t(7), { type: 'archive' });
      b.gmail.catchUp();
      b.sched.drain();
      // Gmail's rows and its count move a moment apart: that is no reason to read the inbox again.
      expect(b.more(), `seed ${seed}`).toEqual(['page: 8 6 5', 'news: 5', 'gone: 7']);
      b.end();
    }
  });

  it('cannot tell where the last row of the page went: Gmail\'s count does, and the inbox is read again', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    b.more();
    b.gmail.elsewhere(t(6), { type: 'archive' });
    b.gmail.catchUp();
    b.sched.advance(DOUBT_MS - 100);
    expect(b.more()).toEqual(['page: 8 7 5', 'news: 5']);
    b.sched.advance(200);
    expect(b.more()).toEqual(['stale']);
    // Said once, however long it stays so.
    b.sched.advance(60_000);
    expect(b.more()).toEqual([]);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 8 7 5 4 3 2 1');
    b.end();
  });

  it('has the inbox read again when its count moved and no row on the page did', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    b.more();
    b.gmail.elsewhere(t(1), { type: 'archive' });
    b.gmail.catchUp();
    b.sched.advance(DOUBT_MS + 200);
    expect(b.more()).toEqual(['stale']);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 8 7 6 5 4 3 2');
    b.sched.advance(60_000);
    expect(b.more()).toEqual([]);
    b.end();
  });

  it('is told while a request is with Gmail too', () => {
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.engine.open(t(2));
    b.sched.advance(20);
    b.gmail.arrive(m(4));
    b.gmail.catchUp();
    b.sched.drain();
    const said = calm(b.more());
    expect(said.slice(0, 2).sort()).toEqual(['news: 4', 'page whole: 4 3 2 1']);
    expect(said[2]).toBe('answer opened 2');
    b.end();
  });

  it('is told from a further page too, and Gmail is put back on the first', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    b.more();
    b.gmail.visit('inbox/p2');
    b.sched.drain();
    expect(b.more()).toEqual(['news: 5 4 3']);
    expect(steps(b.gmail)).toEqual(['inbox', '>inbox']);
    b.end();
  });

  it('is not told twice: a row Gmail draws once more, saying the same, is no news', () => {
    const b = bare(box(3), { quirks: { redraw: 1 } });
    b.readAll();
    expect(b.log()).toEqual(['page whole: 3 2 1', 'answer whole: 3 2 1']);
    b.end();
  });
});

describe('an email', () => {
  it('opens by its id through the address, as one more step in the history, and the browser\'s Back leads to the list', () => {
    const w = full(box(5));
    w.core.open(t(3));
    w.sched.drain();
    expect(w.gmail.opened).toBe(t(3));
    expect(w.runner.showing()).toBe(t(3));
    expect(steps(w.gmail)).toEqual(['inbox', '>' + addressOf(t(3)) + '*']);
    expect(w.gmail.backLeadsToList()).toBe(true);
    // Gmail made no list load for it.
    expect(w.calls.filter((c) => c.type === 'read').length).toBe(1);
    w.dispose();
  });

  it('after another is written over the same step, and closing writes the list over it', () => {
    const w = full(box(5));
    w.core.open(t(3));
    w.sched.drain();
    w.core.move(1);
    w.sched.drain();
    expect(w.gmail.opened).toBe(t(2));
    expect(steps(w.gmail)).toEqual(['inbox', '>' + addressOf(t(2)) + '*']);
    w.core.close();
    w.sched.drain();
    expect(w.gmail.opened).toBeNull();
    expect(steps(w.gmail)).toEqual(['inbox', '>inbox*']);
    w.dispose();
  });

  it('after email, ten times over, makes the history one step longer in all', () => {
    const w = full(box(5));
    for (let i = 0; i < 10; i++) {
      w.core.open(t(1 + (i % 5)));
      w.sched.drain();
      expect(w.gmail.opened).toBe(t(1 + (i % 5)));
      expect(w.gmail.backLeadsToList()).toBe(true);
      expect(w.gmail.history.length).toBe(2);
      w.core.close();
      w.sched.drain();
      expect(w.gmail.history.length).toBe(2);
    }
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('opened after the browser\'s Back gets a step of its own again', () => {
    const w = full(box(5));
    w.core.open(t(3));
    w.sched.drain();
    w.gmail.browserBack();
    w.sched.drain();
    expect(w.core.view.open).toBeNull();
    expect(steps(w.gmail)).toEqual(['>inbox', addressOf(t(3)) + '*']);
    w.core.open(t(4));
    w.sched.drain();
    expect(steps(w.gmail)).toEqual(['inbox', '>' + addressOf(t(4)) + '*']);
    expect(w.gmail.backLeadsToList()).toBe(true);
    w.dispose();
  });

  it('is found by the short id of its row where its id is not of a make the address can be worked out for', () => {
    const b = bare([mail('a3'), mail('a2'), mail('a1')]);
    b.readAll();
    b.engine.open('a2');
    b.sched.drain();
    expect(b.gmail.opened).toBe('a2');
    // Gmail wrote its own id over the short one, as a step of its own.
    expect(steps(b.gmail)).toEqual(['inbox', 'inbox/' + legacyOf('a2') + '*', '>inbox/' + gmailLongId('a2')]);
    b.end();
  });

  it('is asked for by its own address every time: what Gmail\'s address said while another email did not come up is not taken for its own', () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(1));
    b.sched.drain();
    expect(b.gmail.opened).toBe(t(1));
    // The next one does not come up: all the while Gmail's address names it, with the first one still on show.
    b.gmail.quirks = { ...b.gmail.quirks, refused: 1 };
    b.more();
    b.engine.open(t(2));
    b.sched.drain();
    expect(b.more()).toEqual(['answer opened 1']);
    expect(b.gmail.address).toBe(addressOf(t(2)));
    b.gmail.quirks = { ...b.gmail.quirks, refused: 0 };
    b.engine.close();
    b.sched.drain();
    b.more();
    b.engine.open(t(1));
    b.sched.drain();
    expect(b.more()).toEqual(['answer opened 1']);
    expect(b.gmail.opened).toBe(t(1));
    expect(b.gmail.address).toBe(addressOf(t(1)));
    b.end();
  });

  it('whose row was never read is not asked of Gmail', () => {
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.engine.open(t(424242));
    b.sched.advance(100);
    expect(b.more()).toEqual(['answer opened none']);
    expect(steps(b.gmail)).toEqual(['>inbox']);
    b.end();
  });

  it('that does not come up is given up after a while: the address is put right, and the reader closes', () => {
    const w = full(box(3), { quirks: { refused: 1 } });
    w.core.open(t(2));
    w.sched.advance(OPEN_MS - 500);
    expect(w.core.view.open).toBe(t(2));
    expect(w.runner.showing()).toBeNull();
    w.sched.drain();
    expect(w.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    expect(steps(w.gmail)).toEqual(['inbox', '>inbox*']);
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('is over when the user goes back with the browser while Gmail is still bringing it up', () => {
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.engine.open(t(2));
    b.until(() => b.gmail.address !== 'inbox');
    b.gmail.browserBack();
    b.sched.advance(500);
    expect(b.more()).toEqual(['left', 'answer opened none']);
    b.sched.drain();
    expect(b.gmail.opened).toBeNull();
    b.end();
  });

  it('is over the moment the user sends Gmail back to its list while another email is asked for and does not come, also when the asking runs out before the list is in', () => {
    const w = full(box(3));
    w.core.open(t(2));
    w.sched.drain();
    // The next one is asked for and does not come up; the user goes back to the one that is still up.
    w.gmail.quirks = { ...w.gmail.quirks, refused: 1 };
    w.core.open(t(1));
    w.sched.advance(1000);
    w.core.open(t(2));
    w.sched.advance(OPEN_MS - 1050);
    expect(w.gmail.opened).toBe(t(2));
    expect(w.core.view.open).toBe(t(2));
    // Gmail's own Back button, 50 ms before the asking for the other one runs out: Gmail's list is in later than that.
    w.gmail.quirks = { ...w.gmail.quirks, refused: 0 };
    const said = w.said.length;
    w.gmail.visit('inbox');
    w.sched.advance(1);
    expect(log(w).slice(said)).toEqual(['left', 'answer opened none']);
    expect(w.core.view.open).toBeNull();
    w.sched.advance(100);
    expect(w.gmail.opened).toBe(t(2));
    w.sched.drain();
    // The email that was up is not asked for again.
    expect(w.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('is over when the user leaves it with Gmail\'s own Back button, and the list is brought up to date', () => {
    const w = full(box(3));
    w.core.open(t(2));
    w.sched.drain();
    const said = w.said.length;
    const presses = w.gmail.presses;
    w.gmail.visit('inbox');
    // The email is still up, on its way out: the reading is over all the same.
    w.sched.advance(1);
    expect(w.gmail.opened).toBe(t(2));
    expect(w.core.view.open).toBeNull();
    w.sched.drain();
    expect(log(w).slice(said)[0]).toBe('left');
    expect(log(w).at(-1)).toBe('rows whole: 3 2 1');
    expect(w.core.view.open).toBeNull();
    expect(w.runner.showing()).toBeNull();
    expect(w.gmail.presses).toBe(presses + 1);
    expect(w.runner.idle()).toBe(true);
    w.dispose();
  });

  it('that Gmail shows with nobody asking (the browser\'s Forward) is told as that', () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.gmail.browserBack();
    b.sched.drain();
    b.more();
    b.gmail.browserForward();
    b.sched.drain();
    expect(b.more()).toEqual(['opened 2']);
    b.end();
  });

  it('is told as left when the user goes somewhere else in Gmail from it, and closing then asks nothing of Gmail', () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.more();
    b.gmail.visit('sent');
    b.sched.advance(2000);
    expect(b.more()).toEqual(['left']);
    b.engine.close();
    b.sched.advance(100);
    expect(b.more()).toEqual(['answer opened none']);
    expect(b.gmail.address).toBe('sent');
    b.end();
  });

  it('cannot be opened while Gmail shows something else: Gmail is left where the user put it', () => {
    const b = bare(box(3));
    b.readAll();
    b.gmail.visit('sent');
    b.sched.advance(2000);
    b.more();
    b.engine.open(t(2));
    b.sched.advance(100);
    expect(b.more()).toEqual(['answer opened none']);
    expect(b.gmail.address).toBe('sent');
    b.end();
  });

  it('that Gmail leaves unread shows unread again once the list is back', () => {
    const w = full(box(3), { quirks: { staysUnread: 1 } });
    w.core.open(t(2));
    w.sched.drain();
    // Gmail lets everyone expect it to mark the email read.
    expect(w.core.facts(t(2))?.unread).toBe(false);
    w.core.close();
    w.sched.drain();
    expect(w.gmail.box.get(t(2))?.unread).toBe(true);
    expect(w.core.facts(t(2))?.unread).toBe(true);
    w.dispose();
  });

  it('that was read shows read on the list without the list being loaded for it', () => {
    const w = full(box(3));
    w.core.open(t(2));
    w.sched.drain();
    w.core.close();
    w.sched.drain();
    expect(w.gmail.box.get(t(2))?.unread).toBe(false);
    expect(w.core.facts(t(2))?.unread).toBe(false);
    expect(w.calls.filter((c) => c.type === 'read').length).toBe(1);
    w.dispose();
  });
});

describe('a list that is not the inbox', () => {
  /** An inbox of two, and three conversations that are only in Gmail's other lists. */
  const mails = [m(9, { inbox: false }), m(5), m(8, { inbox: false }), m(4), m(7, { inbox: false })];

  it('is never told as the inbox, also while Gmail still has it on show under the inbox\'s address', () => {
    for (const away of ['sent', 'label/Work', 'search/in%3Asent']) {
      const w = full(mails.map((f) => ({ ...f, labels: ['Work'] })));
      expect(w.core.rows()).toEqual([t(5), t(4)]);
      const check = (when: string) => {
        expect(w.core.rows(), `${away}, ${when}`).toEqual([t(5), t(4)]);
        for (const ev of w.said) expect(JSON.stringify(ev), `${away}, ${when}`).not.toMatch(/thread-f:[789]/);
      };
      w.gmail.visit(away);
      for (let ms = 0; ms < 600; ms++) {
        w.sched.advance(1);
        check('going');
      }
      expect(w.engine.atHome()).toBe(false);
      expect(w.engine.near([t(5)])).toBe(false);
      w.gmail.visit('inbox');
      for (let ms = 0; ms < 600; ms++) {
        w.sched.advance(1);
        check('coming back');
      }
      w.sched.drain();
      check('back');
      // What happened to the inbox meanwhile was not seen: it was read again.
      expect(w.calls.filter((c) => c.type === 'read').length).toBe(2);
      expect(w.engine.atHome()).toBe(true);
      expect(w.runner.idle()).toBe(true);
      w.dispose();
    }
  });

  it('is told nothing of, and the inbox is right again after it, when mail changed meanwhile', () => {
    const w = full(mails);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    w.gmail.arrive(m(6));
    w.gmail.elsewhere(t(4), { type: 'archive' });
    w.sched.advance(3000);
    expect(w.core.rows()).toEqual([t(5), t(4)]);
    w.gmail.visit('inbox');
    w.sched.drain();
    expect(w.core.rows()).toEqual([t(6), t(5)]);
    w.dispose();
  });
});

describe('the engine', () => {
  it('says which conversations are at hand in what Gmail shows', () => {
    const b = bare(box(8), { page: 3 });
    expect(b.engine.near([t(8)])).toBe(false);
    b.readAll();
    expect(b.engine.near([t(8), t(7), t(6)])).toBe(true);
    expect(b.engine.near([t(8), t(5)])).toBe(false);
    expect(b.engine.near([])).toBe(true);
    b.engine.open(t(7));
    b.sched.drain();
    expect(b.engine.near([t(7)])).toBe(true);
    expect(b.engine.near([t(8)])).toBe(false);
    expect(b.engine.near([t(7), t(8)])).toBe(false);
    b.end();
  });

  it("hands out Gmail's own row of a conversation, of whichever page it was read on", () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    expect(b.engine.row(t(8))).toBe(b.gmail.rowEl(t(8)));
    expect(b.engine.row(t(2))?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')).toBe('#' + t(2));
    expect(b.engine.row(t(99))).toBeUndefined();
    b.end();
  });

  it('lets go of the rows of mail that is no longer in the inbox', () => {
    const b = bare(box(3));
    b.readAll();
    b.gmail.elsewhere(t(1), { type: 'archive' });
    b.readAll();
    expect(b.engine.row(t(1))).toBeUndefined();
    expect(b.engine.row(t(2))).toBeDefined();
    b.end();
  });

  it('says whether Gmail is where our screen can stand in for it', () => {
    const b = bare(box(3));
    b.readAll();
    expect(b.engine.atHome()).toBe(true);
    b.engine.open(t(2));
    b.sched.drain();
    expect(b.engine.atHome()).toBe(true);
    b.gmail.visit('settings/general');
    expect(b.engine.atHome()).toBe(false);
    b.end();
  });

  it('answers what it cannot do yet as not done', () => {
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.engine.act(7, { type: 'archive' }, [t(2)], 9);
    b.sched.advance(10);
    b.engine.undo(8, 7);
    b.sched.advance(10);
    b.engine.read('id:' + t(2), 10);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 7', 'refused 8', 'answer: ']);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(true);
    b.end();
  });

  it('takes one request at a time', () => {
    const b = bare(box(3));
    b.read();
    expect(() => b.engine.open(t(2))).toThrow();
    b.end();
  });

  it('says nothing more once it is stopped, and looks afresh when started again', () => {
    const b = bare(box(8), { page: 3 });
    b.read();
    b.hears('news: 5 4 3');
    b.engine.stop();
    const said = b.said.length;
    b.gmail.arrive(m(9));
    b.sched.advance(60_000);
    expect(b.said.length).toBe(said);
    expect(b.sched.pending()).toBe(0);
    b.engine.start();
    b.more();
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 9 8 7 6 5 4 3 2 1');
    b.end();
  });

  it('goes on when whoever listens fails on something it said: the rest is still said, and the next request is served', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      b.more();
      b.hear((ev) => {
        if (ev.type !== 'page') return;
        b.hear(null);
        throw new Error('whoever listens failed');
      });
      // New mail: the page as it stands and the row that is new are said in one go.
      b.gmail.arrive(m(4));
      b.gmail.catchUp();
      let failed = 0;
      for (let ms = 0; ms < 2000; ms += 5) {
        try {
          b.sched.advance(5);
        } catch {
          failed++;
        }
      }
      expect(failed, `seed ${seed}`).toBe(1);
      expect(b.more(), `seed ${seed}`).toContain('news: 4');
      b.readAll();
      expect(b.more().at(-1), `seed ${seed}`).toBe('answer whole: 4 3 2 1');
      b.end();
    }
  });

  it('stopped by whoever listens in the middle of what it had to say, keeps the rest to itself for good', () => {
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.hear((ev) => {
      if (ev.type === 'page') b.engine.stop();
    });
    // New mail, and a conversation taken out: the page as it stands, the new row and the one that left, in one go.
    b.gmail.arrive(m(4));
    b.gmail.elsewhere(t(2), { type: 'archive' });
    b.gmail.catchUp();
    b.sched.advance(2000);
    expect(b.more()).toEqual(['page whole: 4 3 1']);
    b.hear(null);
    b.engine.start();
    b.sched.advance(2000);
    // Started again it tells how things stand from then on, not what it had left to say when it was stopped.
    expect(b.more()).toEqual([]);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 4 3 1');
    b.end();
  });

  it('comes to rest: with nothing asked and nothing changing, it does nothing at all', () => {
    const w = full(box(8), { page: 3 });
    expect(w.sched.pending()).toBe(0);
    const said = w.said.length;
    w.sched.advance(600_000);
    expect(w.said.length).toBe(said);
    w.dispose();
  });
});

describe('for the screen', () => {
  const revs = (b: ReturnType<typeof bare>, ...ns: number[]) => ns.map((n) => b.engine.rev(t(n)));

  it("keeps Gmail's own row of every conversation it read, on whichever page, and lets go of those that left the inbox", () => {
    const b = bare(box(5), { page: 3 });
    expect(b.engine.row(t(5))).toBeUndefined();
    expect(b.engine.rev(t(5))).toBe(0);
    b.readAll();
    for (const n of [5, 4, 3, 2, 1]) {
      const row = b.engine.row(t(n))!;
      expect(row.querySelector('[data-thread-id]')!.getAttribute('data-thread-id'), `row of ${n}`).toBe('#' + t(n));
      expect(b.engine.rev(t(n))).toBeGreaterThan(0);
    }
    // The first page's rows are the ones Gmail has on show.
    expect(b.engine.row(t(4))).toBe(b.gmail.rowEl(t(4)));
    b.gmail.elsewhere(t(4), { type: 'archive' });
    b.readAll();
    expect(b.engine.row(t(4))).toBeUndefined();
    expect(b.engine.rev(t(4))).toBe(0);
    expect(b.engine.row(t(1))).toBeDefined();
    b.end();
  });

  it('numbers a row anew when Gmail makes it say something else, and leaves the number when the row is only loaded or drawn again as it was', () => {
    const b = bare(box(3), { quirks: { redraw: 1 } });
    b.readAll();
    const was = revs(b, 3, 2, 1);
    // Refresh, and Gmail drawing every cell once more: the same rows saying the same.
    b.readAll();
    b.sched.advance(1000);
    expect(revs(b, 3, 2, 1)).toEqual(was);
    // Read elsewhere: what the core goes by changed.
    b.gmail.elsewhere(t(2), { type: 'read', on: true });
    b.gmail.catchUp();
    b.sched.advance(100);
    const then = revs(b, 3, 2, 1);
    expect(then[1]).toBeGreaterThan(was[1]!);
    expect([then[0], then[2]]).toEqual([was[0], was[2]]);
    // Another preview: nothing the core goes by changed, and nothing is said. The row says something else all the same.
    b.more();
    b.gmail.reword(t(1), 'See you at four');
    b.sched.advance(100);
    expect(b.more()).toEqual([]);
    const last = revs(b, 3, 2, 1);
    expect(last[2]).toBeGreaterThan(then[2]!);
    expect([last[0], last[1]]).toEqual([then[0], then[1]]);
    b.end();
  });

  it('numbers a row anew when it is another row of Gmail\'s: the conversation went to the top', () => {
    const b = bare(box(3));
    b.readAll();
    const [was] = revs(b, 1);
    const row = b.engine.row(t(1));
    b.gmail.bump(t(1));
    b.gmail.catchUp();
    b.sched.advance(100);
    expect(b.engine.row(t(1))).not.toBe(row);
    expect(b.engine.rev(t(1))).toBeGreaterThan(was!);
    b.end();
  });

  it("has Gmail's view of the first page from the moment it is seen, and keeps it while Gmail shows something else", () => {
    const b = bare(box(3), { unstarted: true });
    expect(b.engine.homeView()).toBeNull();
    b.gmail.start();
    b.hears('page whole: 3 2 1');
    const home = b.engine.homeView()!;
    expect(home.getAttribute('role')).toBe('main');
    expect(home.querySelectorAll('tr.zA').length).toBe(3);
    b.gmail.visit('sent');
    b.sched.advance(2000);
    expect(b.engine.homeView()).toBe(home);
    b.end();
  });

  it('says our screen can stand while Gmail is on its inbox or an email of it, and until its next view is in when it goes elsewhere', () => {
    const b = bare(box(3));
    b.readAll();
    expect(b.engine.atHome()).toBe(true);
    // On its way to Sent, Gmail still has the inbox's list on show.
    b.gmail.visit('sent');
    expect(b.gmail.onShow).toBe('home');
    expect(b.engine.atHome()).toBe(true);
    b.until(() => b.gmail.onShow === 'other');
    expect(b.engine.atHome()).toBe(false);
    b.sched.advance(1000);
    expect(b.engine.atHome()).toBe(false);
    // On its way back, the address says so at once: Sent's list is still on show.
    b.gmail.visit('inbox');
    expect(b.gmail.onShow).toBe('other');
    expect(b.engine.atHome()).toBe(true);
    b.sched.advance(1000);
    // An email of the inbox, and leaving from it: the email is Gmail's own to show until the next view is in.
    b.engine.open(t(2));
    b.hears('answer opened 2');
    expect(b.engine.atHome()).toBe(true);
    b.gmail.visit('settings/general');
    expect(b.gmail.onShow).toBe('reader');
    expect(b.engine.atHome()).toBe(false);
    b.end();
  });

  it('tells the screen when Gmail has another view on show or its list was read anew, also when there is nothing to say', () => {
    const b = bare(box(3));
    let looks = 0;
    b.engine.onLook = () => looks++;
    b.readAll();
    expect(looks).toBeGreaterThan(0);
    // Nothing happens: nothing is told.
    looks = 0;
    b.more();
    b.sched.advance(60_000);
    expect(looks).toBe(0);
    // Gmail goes somewhere else: no word for the core, and the screen has to know.
    b.gmail.visit('settings/general');
    b.sched.advance(2000);
    expect(b.more()).toEqual([]);
    expect(looks).toBe(1);
    b.gmail.visit('inbox');
    b.sched.advance(2000);
    expect(looks).toBeGreaterThanOrEqual(2);
    // A row says something else with nothing for the core in it.
    looks = 0;
    b.more();
    b.gmail.reword(t(1), 'Moved to five');
    b.sched.advance(100);
    expect(b.more()).toEqual([]);
    expect(looks).toBe(1);
    // After everything there was to say was said.
    const order: string[] = [];
    b.hear((ev) => order.push(ev.type));
    b.engine.onLook = () => order.push('look');
    b.gmail.arrive(m(4));
    b.gmail.catchUp();
    b.sched.advance(100);
    // (Gmail's count follows its rows a moment later: the page is told once more then, as the whole inbox.)
    expect(order.slice(0, 3)).toEqual(['page', 'news', 'look']);
    expect(order.at(-1)).toBe('look');
    b.end();
  });

  it("says which email Gmail's reader has up at the very moment it is asked, and none once Gmail was told to leave it", () => {
    const b = bare(box(3));
    b.readAll();
    expect(b.engine.showing()).toBeNull();
    expect(b.engine.moving).toBe(false);
    b.engine.open(t(3));
    expect(b.engine.moving).toBe(true);
    expect(b.engine.showing()).toBeNull();
    b.sched.drain();
    expect(b.engine.moving).toBe(false);
    expect(b.engine.showing()).toBe(t(3));
    // The next one is asked for: the one that is up is the one on show until the other is.
    b.engine.open(t(2));
    expect(b.engine.moving).toBe(true);
    b.until(() => b.gmail.address === addressOf(t(2)));
    expect(b.gmail.opened).toBe(t(3));
    expect(b.engine.showing()).toBe(t(3));
    b.sched.drain();
    expect(b.engine.showing()).toBe(t(2));
    // Gmail comes up with another one by itself: it is read off the page, whatever was said last.
    b.gmail.visit(addressOf(t(1)));
    b.until(() => b.gmail.opened === t(1));
    expect(b.engine.showing()).toBe(t(1));
    b.sched.drain();
    // Told to go back to its list: the email still up is on its way out.
    b.engine.close();
    expect(b.gmail.opened).toBe(t(1));
    expect(b.engine.moving).toBe(true);
    expect(b.engine.showing()).toBeNull();
    b.sched.drain();
    expect(b.engine.moving).toBe(false);
    expect(b.engine.showing()).toBeNull();
    b.end();
  });

  it("tells the screen when Gmail's reader comes to show another email, also in the view it had up and with nothing to say about it", () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(3));
    b.sched.drain();
    // The next one does not come up, and all the while nothing is said.
    b.gmail.quirks = { ...b.gmail.quirks, refused: 1 };
    b.engine.open(t(2));
    b.sched.advance(1000);
    let looks = 0;
    b.engine.onLook = () => looks++;
    b.more();
    b.sched.advance(1000);
    expect(looks).toBe(0);
    b.gmail.doc.querySelector('div[role="main"] h2.hP')!.setAttribute('data-thread-perm-id', t(1));
    b.sched.advance(LOOK_MS);
    expect(b.more()).toEqual([]);
    expect(looks).toBe(1);
    expect(b.engine.showing()).toBe(t(1));
    b.sched.drain();
    b.end();
  });
});
