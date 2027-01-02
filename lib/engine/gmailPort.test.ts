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
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { gmailLongId, legacyOf, NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted, pageWorld, type PageWorld, type PageWorldOptions } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { CURSOR_MS, HEAD_MS, HOLDS_MS, KEY_MS, OFF_MS } from './act/star';
import { OUR_NOTICE, showsLoading } from './dom';
import { COME_MS, DOUBT_MS, GmailPort, HEARD_MS, KEPT_LEFT, LOOK_MS, MAX_PAGES, MAX_RETRIES, OPEN_MS, PAGE_MS, PART_MS, REFRESH_MS, RETRY_MOST_MS, RETRY_MS, SLOW_MS, START_MS, TICK_MS } from './gmailPort';
import { pressKey } from './press';
import { longId } from './token';
import { LOST_MS } from './visits';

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
    case 'peeked':
    case 'entered':
      return `${ev.type} ${nums([ev.id])}`;
    case 'left':
    case 'stale':
      return ev.type;
    case 'acked':
      return `acked ${ev.cmd}${ev.undo ? ' with Undo' : ''}`;
    case 'refused':
      return `refused ${ev.cmd}${ev.row ? ' there' : ''}`;
    case 'perhaps':
      return `perhaps ${ev.cmds.join(' or ')}`;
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

/** Gmail's Undo, while a notice that offers it is up. */
const undoLink = (gmail: TestPage): HTMLElement | null => gmail.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');

/** The pages of a test are let go of only once the event loop has gone round: tests that wait for nothing would pile them up, gigabytes of them. */
afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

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
    const f = m(2, { unread: false, starred: true, star: 'red-bang', important: true, attachment: true, labels: ['Projects/Alpha', 'Work'], labelColors: { Work: '#16a765', 'Projects/Alpha': '#ddd' }, senders: ['Ann Lee', 'Bo'], subject: 'Lunch & plans' });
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
    expect(b.log()).toEqual(['entered 2']);
    b.readAll();
    expect(b.more()).toEqual(['entered 2', 'page whole: 3 2 1', 'opened none', 'answer whole: 3 2 1']);
    // The step the tab was opened on is written over: the history is as long as it was.
    expect(steps(b.gmail)).toEqual(['>inbox']);
    b.end();
  });

  it('leaves an email the tab was opened on where it is: a read that was asked for before it was up ends with nothing, and the inbox is read once the email was left', () => {
    const b = bare(box(3), { at: addressOf(t(2)) });
    b.read();
    b.sched.advance(60_000);
    expect([b.log(), b.gmail.opened]).toEqual([['entered 2', 'answer: '], t(2)]);
    b.more();
    b.gmail.visit('inbox');
    b.sched.drain();
    expect(b.more()).toEqual(['left', 'page whole: 3 2 1', 'stale']);
    b.end();
    const w = pageWorld(box(3), { at: addressOf(t(2)), quirks: { bySelf: 0 } });
    w.runner.refresh();
    w.sched.drain();
    expect([w.gmail.opened, w.core.view.guest, w.core.rows(), w.runner.idle()]).toEqual([t(2), t(2), [], true]);
    w.core.close();
    w.sched.drain();
    expect([w.gmail.opened, w.core.view.open, w.core.rows(), w.runner.idle()]).toEqual([null, null, [t(3), t(2), t(1)], true]);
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
    const group = b.gmail.doc.querySelector('[role="main"] [act="20"]')!.closest<HTMLElement>('.G-Ni')!;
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

  it('whose further pages do not come is told as not read in full, and tried again for as long as it takes, after a longer wait each time', () => {
    const b = bare(box(8), { page: 3, quirks: { stalls: 1 } });
    b.read();
    b.sched.advance(PAGE_MS + 5000);
    expect(b.log()).toEqual(['page: 8 7 6', 'rows: 8 7 6', 'answer: 8 7 6']);
    expect(b.engine.broken).toBe(false);
    for (let i = 0; i < MAX_RETRIES + 4; i++) {
      const wait = Math.min(RETRY_MS * 2 ** i, RETRY_MOST_MS);
      // (The first of them was heard of up to 5s after it was given.)
      b.sched.advance(wait - 5_100);
      expect(b.more(), String(i)).not.toContain('stale');
      b.until(() => b.more().includes('stale'), 5_200);
      b.read();
      b.hears('answer: 8 7 6');
    }
    // From the fourth answer on the user is told that this is not all.
    expect(b.said.flatMap((ev) => (ev.type === 'rows' && ev.asked ? [!!ev.short] : []))).toEqual([false, false, false, true, true, true, true, true]);
    // Gmail's pages come again.
    b.gmail.quirks.stalls = 0;
    b.until(() => b.more().includes('stale'), RETRY_MOST_MS + 100);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: 8 7 6 5 4 3 2 1');
    b.sched.advance(600_000);
    expect(b.more()).not.toContain('stale');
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
    expect(answer).toMatchObject({ complete: false, short: { total: MAX_PAGES + 2, size: 1, most: true } });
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
    // (That 1 was taken out, not pushed off the page, the engine says once Gmail's count has stood for a moment.)
    expect(log(w).slice(-2)).toEqual(['rows whole: 4 3 2', 'gone: 1']);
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
    const group = w.gmail.doc.querySelector('[role="main"] [act="20"]')!.closest<HTMLElement>('.G-Ni')!;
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

  /**
   * Gmail goes off to all its mail by itself `ms` after Refresh was pressed, and is brought back. The first page is not
   * kept up to date while it is not on show, so it still has the 1 that was archived elsewhere, whenever "Loading…" goes.
   */
  const goesOff = (b: ReturnType<typeof bare>, ms: number) => {
    b.gmail.elsewhere(t(1), { type: 'archive' });
    const pressed = b.gmail.presses;
    for (let n = 0; b.gmail.presses === pressed && n < 5000; n += 10) b.sched.advance(10);
    expect(b.gmail.presses).toBe(pressed + 1);
    b.sched.advance(ms);
    b.gmail.tab.go('all', true, false);
    b.sched.drain();
  };
  const LEFT = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => [100, 200, 300, 400, 500, 600].map((ms) => [seed, ms] as const));

  it('says nothing of a list that was not on show all the while, for a read of the inbox', () => {
    for (const [seed, ms] of LEFT) {
      const b = bare(box(3), { seed, quirks: { lateAll: 1 } });
      b.sched.advance(8000);
      b.more();
      b.read();
      goesOff(b, ms);
      const said = b.more();
      expect(said.filter((x) => x.includes('whole') && x.endsWith(' 1')), `seed ${seed}, ${ms}ms: ${said}`).toEqual([]);
      b.end();
    }
  });

  it('says nothing of such a list for a Refresh of our own either, and is pressed again', () => {
    for (const [seed, ms] of LEFT) {
      const b = bare(box(3), { seed, quirks: { lateAll: 1 } });
      b.readAll();
      b.sched.advance(8000);
      b.more();
      b.engine.freshen();
      goesOff(b, ms);
      const said = b.more();
      expect(said.filter((x) => x.startsWith('rows whole') && x.endsWith(' 1')), `seed ${seed}, ${ms}ms: ${said}`).toEqual([]);
      expect(said.filter((x) => x.startsWith('rows whole')).at(-1), `seed ${seed}, ${ms}ms: ${said}`).toBe('rows whole: 3 2');
      b.end();
    }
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

  it('does not take rows that new mail pushed off a full page for taken out, while the count of before still makes that page look like the whole inbox', () => {
    for (let seed = 1; seed <= 40; seed++) {
      // Three rows to a page, and three conversations: the page is full, and it is the whole inbox.
      const b = bare(box(3), { page: 3, seed });
      b.readAll();
      b.more();
      b.gmail.arrive(m(4));
      b.gmail.arrive(m(5));
      b.gmail.catchUp();
      b.sched.advance(DOUBT_MS * 3);
      const said = b.more();
      expect(said.filter((x) => x.startsWith('gone')), `seed ${seed}`).toEqual([]);
      expect(said, `seed ${seed}`).toContain('news: 5 4');
      b.readAll();
      expect(b.more().at(-1), `seed ${seed}`).toBe('answer whole: 5 4 3 2 1');
      b.end();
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

  it('is not asked of Gmail where its row was never read and its id is of no make of Gmail\'s', () => {
    // (With an id of Gmail's own that is all it takes: search.test.ts.)
    const b = bare(box(3));
    b.readAll();
    b.more();
    b.engine.open('msg-1');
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
    expect(b.more()).toEqual(['entered 2']);
    b.end();
  });

  it("that a change was made to behind our list, and the browser's Forward leads to, is the user's from then on", () => {
    const were = new Set<string>();
    // With no notice Gmail stays until it leaves by itself, for its list of all mail, now and then at a step of its own: the way back goes past both, and they are still there.
    const both = `>inbox all/${longId(t(1))}* all`;
    for (let seed = 1; seed <= 8; seed++) {
      const b = bare([...box(5).slice(0, 4), m(1, { unread: false })], { seed, page: 3, quirks: { noNotice: 1 } });
      b.readAll();
      b.gmail.cmd = 7;
      b.engine.act(7, { type: 'read', on: false }, [t(1)], 50);
      b.sched.drain();
      const history = steps(b.gmail).join(' ');
      were.add(history);
      if (history.endsWith(both)) {
        b.gmail.browserForward();
        b.sched.drain();
        expect([b.more().includes('entered 1'), b.gmail.opened, b.gmail.backLeadsToList()], `seed ${seed}`).toEqual([true, t(1), true]);
      }
      b.end();
    }
    expect([...were].filter((x) => x.endsWith(both)), [...were].join(', ')).not.toEqual([]);
  });

  it("that the browser's Forward leads to from a further page, in the middle of a read of the inbox: Back leads to our list, and Gmail to its first page", () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.gmail.browserBack();
    b.sched.drain();
    b.read();
    b.until(() => b.gmail.address === 'inbox/p2');
    b.gmail.browserForward();
    b.sched.drain();
    expect([b.gmail.opened, steps(b.gmail)]).toEqual([t(2), ['inbox/p2', '>' + addressOf(t(2)) + '*']]);
    expect(b.gmail.backLeadsToList()).toBe(true);
    b.gmail.browserBack();
    b.sched.advance(1);
    expect(b.engine.atHome()).toBe(true);
    b.sched.drain();
    expect([b.gmail.address, b.gmail.onShow, b.log().includes('left')]).toEqual(['inbox', 'home', true]);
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

  it('that Gmail leaves unread is read in Gmail too once the list is back: it is told, once', () => {
    const w = full(box(3), { quirks: { staysUnread: 1 } });
    w.core.open(t(2));
    w.sched.drain();
    // Gmail lets everyone expect it to mark the email read.
    expect(w.core.facts(t(2))?.unread).toBe(false);
    w.core.close();
    w.sched.drain();
    expect([w.gmail.box.get(t(2))?.unread, w.core.facts(t(2))?.unread]).toEqual([false, false]);
    expect(w.calls.filter((c) => c.type === 'read').length).toBe(1);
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

describe('a change', () => {
  const ARCHIVE = { type: 'archive' } as const;
  /** What the engine said since, whatever the order Gmail's rows and its notice came in. */
  const sorted = (lines: string[]): string[] => calm(lines).sort();
  const noticeOf = (gmail: TestPage): string | null => gmail.doc.querySelector('.b8.UC.bAp .bAq')?.textContent ?? null;
  const click = (el: Element): void => void el.dispatchEvent(new (el.ownerDocument.defaultView!.MouseEvent)('click', { bubbles: true }));
  /** The engine is asked for a change, as the runner asks. */
  const act = (b: ReturnType<typeof bare>, cmd: number, op: Parameters<GmailPort['act']>[1], ...ns: number[]): void => {
    b.gmail.cmd = cmd;
    b.engine.act(cmd, op, ns.map(t), 9);
  };

  it("is made with the row's own button: Gmail is told at that moment, the row leaving shows it, and the notice brings Gmail's Undo", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      b.more();
      act(b, 7, ARCHIVE, 2);
      b.sched.advance(1);
      // Told, and nothing before it that shows the change.
      expect(b.more(), `seed ${seed}`).toEqual(['told 7']);
      expect(b.gmail.did).toEqual([{ cmd: 7, op: ARCHIVE, ids: [t(2)] }]);
      b.sched.advance(HEARD_MS);
      const said = b.more();
      expect(sorted(said), `seed ${seed}`).toEqual(expect.arrayContaining(['acked 7 with Undo', 'gone: 2', 'page whole: 3 1']));
      expect(said.filter((x) => x.startsWith('acked')).at(-1), `seed ${seed}`).toBe('acked 7 with Undo');
      expect(said, `seed ${seed}`).not.toContain('silent 7');
      // Nothing was loaded for it, and Gmail is where it was.
      expect(b.gmail.presses).toBe(1);
      expect(b.gmail.address).toBe('inbox');
      b.end();
    }
  });

  it('whose row leaves before the notice is up is said to be made then, and once more with Undo when the notice comes', () => {
    const b = bare(box(3), { seed: 1 });
    b.readAll();
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.until(() => !b.gmail.rowEl(t(2)) && b.said.some((ev) => ev.type === 'gone'));
    expect(undoLink(b.gmail)).toBeNull();
    expect(b.more()).toEqual(['told 7', 'page whole: 3 1', 'gone: 2', 'acked 7']);
    b.until(() => !!undoLink(b.gmail));
    b.sched.advance(LOOK_MS);
    expect(b.more()).toEqual(['acked 7 with Undo']);
    b.sched.advance(HEARD_MS);
    expect(b.more()).toEqual([]);
    b.end();
  });

  it('marks a row read, or unread, with the button the row has for it: the row changes in place', () => {
    const b = bare([m(3), m(2, { unread: false }), m(1)]);
    b.readAll();
    b.more();
    act(b, 7, { type: 'read', on: true }, 3);
    b.sched.advance(HEARD_MS);
    expect(b.gmail.box.get(t(3))?.unread).toBe(false);
    expect(sorted(b.more())).toEqual(['acked 7', 'acked 7 with Undo', 'news: 3', 'page whole: 3 2 1', 'told 7']);
    act(b, 8, { type: 'read', on: false }, 2);
    b.sched.advance(HEARD_MS);
    expect(b.gmail.box.get(t(2))?.unread).toBe(true);
    expect(sorted(b.more())).toEqual(['acked 8', 'acked 8 with Undo', 'news: 2', 'page whole: 3 2 1', 'told 8']);
    expect(b.gmail.did.map((d) => d.cmd)).toEqual([7, 8]);
    b.end();
  });

  it('is not made when the row already says so: there is no button to press for it', () => {
    const b = bare([m(3), m(2, { unread: false })]);
    b.readAll();
    b.more();
    act(b, 7, { type: 'read', on: false }, 3);
    b.sched.advance(10);
    act(b, 8, { type: 'read', on: true }, 2);
    b.sched.advance(HEARD_MS);
    expect(b.more()).toEqual(['refused 7', 'refused 8']);
    expect(b.gmail.did).toEqual([]);
    b.end();
  });

  it('that Gmail does not take is told as unanswered when its time is up', () => {
    const b = bare(box(3), { quirks: { dropped: 1 } });
    b.readAll();
    b.more();
    act(b, 7, ARCHIVE, 2);
    // Whoever waits for its answer hears long before that not to.
    b.sched.advance(SLOW_MS - 10);
    expect(b.more()).toEqual(['told 7']);
    b.sched.advance(20);
    expect(b.more()).toEqual(['slow 7']);
    b.sched.advance(HEARD_MS - SLOW_MS - 20);
    expect(b.more()).toEqual([]);
    b.sched.advance(20);
    expect(b.more()).toEqual(['silent 7']);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(true);
    b.end();
  });

  it('that Gmail answers in time is never said to be slow', () => {
    let inTime = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('told 7');
      const at = b.sched.now;
      b.until(() => b.log().some((x) => x.startsWith('acked 7')));
      const late = b.sched.now - at > SLOW_MS;
      if (!late) inTime++;
      b.sched.drain();
      expect(b.log().filter((x) => x === 'slow 7').length, `seed ${seed}`).toBe(late ? 1 : 0);
      b.end();
    }
    expect(inTime).toBeGreaterThan(10);
  });

  it("for which no notice comes is made all the same, as the row shows, and Gmail's Undo is not for it", () => {
    const b = bare(box(3), { quirks: { noNotice: 1 } });
    b.readAll();
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(HEARD_MS + 10);
    expect(b.more()).toEqual(['told 7', 'page whole: 3 1', 'gone: 2', 'acked 7']);
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 8']);
    b.end();
  });

  it('to the last row of a page of several: the row leaving that page does not tell where it went, so Gmail\'s notice does, or the inbox read again', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(8), { page: 3, seed, quirks: { noNotice: seed % 2 } });
      b.readAll();
      b.more();
      act(b, 7, ARCHIVE, 6);
      b.sched.advance(HEARD_MS + DOUBT_MS + 500);
      const said = b.more();
      // The next conversation came up at the page's end. Whether 6 was taken out or pushed off is not for the rows to say.
      expect(said, `seed ${seed}`).toContain('news: 5');
      expect(said, `seed ${seed}`).not.toContain('gone: 6');
      expect(said, `seed ${seed}`).not.toContain('acked 7');
      // Gmail's count is one less than the engine's own: the inbox has to be read again.
      expect(said, `seed ${seed}`).toContain('stale');
      expect(said, `seed ${seed}`).toContain(seed % 2 ? 'silent 7' : 'acked 7 with Undo');
      b.readAll();
      expect(b.more().at(-1), `seed ${seed}`).toBe('answer whole: 8 7 5 4 3 2 1');
      b.end();
    }
  });

  it('to every row of the first page of several: that page stands empty for a moment, and that is not an empty inbox', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(5), { page: 3, seed });
      b.readAll();
      b.more();
      act(b, 7, ARCHIVE, 5, 4, 3);
      b.sched.advance(HEARD_MS + DOUBT_MS + 500);
      const said = b.more();
      expect(said.filter((x) => /^gone:.* [12]\b|^page whole: $/.test(x)), `seed ${seed}`).toEqual([]);
      b.readAll();
      expect(b.more().at(-1), `seed ${seed}`).toBe('answer whole: 2 1');
      b.end();
    }
    // Where the others were archived elsewhere it is empty, once the list is loaded afresh.
    const b = bare(box(5), { page: 3 });
    b.readAll();
    for (const n of [2, 1]) b.gmail.elsewhere(t(n), ARCHIVE);
    act(b, 7, ARCHIVE, 5, 4, 3);
    b.sched.advance(HEARD_MS + DOUBT_MS + 500);
    b.readAll();
    expect(b.more().at(-1)).toBe('answer whole: ');
    b.end();
  });

  it('whose press Gmail did not take, to a row that mail coming in then pushes off the page: the row is not taken for archived', () => {
    const b = bare(box(8), { page: 3, quirks: { dropped: 1 } });
    b.readAll();
    b.more();
    act(b, 7, ARCHIVE, 6);
    b.sched.advance(50);
    b.gmail.arrive(m(9));
    b.gmail.catchUp();
    b.sched.advance(HEARD_MS + DOUBT_MS + 500);
    const said = b.more();
    expect(said).toContain('news: 9');
    expect(said).not.toContain('gone: 6');
    expect(said.filter((x) => x.startsWith('acked'))).toEqual([]);
    expect(said).toContain('silent 7');
    expect(b.gmail.box.get(t(6))?.inbox).toBe(true);
    b.end();
  });

  it('waits while Gmail shows something else, and is made when the inbox is back', () => {
    const b = bare(box(3));
    b.readAll();
    b.gmail.visit('sent');
    b.sched.advance(2000);
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(START_MS * 3);
    expect(b.more()).toEqual([]);
    expect(b.gmail.address).toBe('sent');
    expect(b.gmail.box.get(t(2))?.inbox).toBe(true);
    // It does not keep looking meanwhile, however long the user stays there.
    expect(b.sched.pending()).toBe(1);
    b.gmail.visit('inbox');
    b.hears('told 7');
    expect(b.gmail.box.get(t(2))?.inbox).toBe(false);
    b.end();
  });

  it("to the email in Gmail's reader is made with the reader's toolbar: Gmail leaves the reader by itself, and that is said as Gmail's doing", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      b.more();
      act(b, 7, ARCHIVE, 2);
      b.sched.advance(1);
      expect(b.more(), `seed ${seed}`).toEqual(['told 7']);
      expect(b.gmail.box.get(t(2))?.inbox).toBe(false);
      // The next request is not begun while Gmail is on its way out: its step and ours would cross.
      b.engine.open(t(1));
      b.hears('answer opened 1');
      const said = b.more();
      expect(said, `seed ${seed}`).not.toContain('left');
      expect(said.indexOf('opened none'), `seed ${seed}`).toBeGreaterThanOrEqual(0);
      expect(said.indexOf('opened none'), `seed ${seed}`).toBeLessThan(said.indexOf('answer opened 1'));
      expect(b.gmail.opened, `seed ${seed}`).toBe(t(1));
      expect(b.gmail.backLeadsToList(), `seed ${seed}`).toBe(true);
      b.end();
    }
  });

  it('to the email in the reader: its row in the list Gmail kept, still standing there for a moment and turned read, tells nothing', () => {
    let stood = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const b = bare(box(4), { seed });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      b.more();
      act(b, 7, ARCHIVE, 2);
      b.hears('opened none');
      if (b.gmail.rowEl(t(2))) stood++;
      b.sched.drain();
      const said = b.more();
      // The email was unread until it was opened: the row Gmail kept says "read" now, and is behind all the same.
      expect(said, `seed ${seed}`).not.toContain('news: 2');
      expect(said, `seed ${seed}`).toContain('gone: 2');
      expect(b.engine.near([t(2)]), `seed ${seed}`).toBe(false);
      b.end();
    }
    // (The scene is about a list that is behind: in some of the runs it was.)
    expect(stood).toBeGreaterThan(0);
  });

  it.each([1, 11, 21, 31])('to a row Gmail still changes before it takes it out (the email was read a moment ago, and turns read in the list): the row tells nothing (ten runs from seed %s)', (from) => {
    for (let seed = from; seed < from + 10; seed++) {
      const b = bare(box(4), { seed });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      b.engine.close();
      b.hears('answer opened none');
      b.more();
      act(b, 7, ARCHIVE, 2);
      b.sched.drain();
      const said = b.more();
      expect(said.slice(said.indexOf('told 7')), `seed ${seed}`).not.toContain('news: 2');
      expect(said, `seed ${seed}`).toContain('gone: 2');
      b.end();
    }
  });

  it('marks the email in the reader unread with the toolbar too, and the reader is left', () => {
    const b = bare([m(3), m(2, { unread: false }), m(1)]);
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.more();
    act(b, 7, { type: 'read', on: false }, 2);
    b.sched.drain();
    expect(b.gmail.box.get(t(2))?.unread).toBe(true);
    expect(b.gmail.opened).toBeNull();
    const said = b.more();
    // Gmail leaving the email by itself is the sign that it took the press.
    expect(said.slice(0, 3)).toEqual(['told 7', 'acked 7', 'opened none']);
    expect(said).not.toContain('left');
    expect(said).not.toContain('silent 7');
    b.end();
  });

  it('also the moment it comes up: where it was unread that waits until Gmail takes it, and it is unread for good', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare([m(3), m(2), m(1, { unread: false })], { seed });
      b.readAll();
      for (const [n, wait] of [[2, 50], [1, 0]] as const) {
        b.engine.open(t(n));
        b.hears(`answer opened ${n}`);
        const at = b.sched.now;
        b.more();
        act(b, 7 + n, { type: 'read', on: false }, n);
        b.hears(`told ${7 + n}`);
        const took = b.sched.now - at;
        expect(took >= wait && took <= wait + 5, `seed ${seed}, ${n}: ${took}ms`).toBe(true);
        b.sched.drain();
        expect([b.gmail.box.get(t(n))!.unread, b.gmail.opened, b.gmail.ignored], `seed ${seed}, ${n}`).toEqual([true, null, []]);
        expect(b.more().filter((x) => x.startsWith(`acked ${7 + n}`)), `seed ${seed}, ${n}`).not.toEqual([]);
      }
      b.end();
    }
  });

  it('does not wait for ever for Gmail to leave its reader: the next request goes on when it does not', () => {
    const b = bare([m(3), m(2), m(1)], { quirks: { dropped: 1 } });
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(1);
    b.engine.open(t(1));
    b.sched.advance(PART_MS - 50);
    expect(b.more()).toEqual(['told 7', 'slow 7']);
    b.hears('answer opened 1');
    expect(b.gmail.opened).toBe(t(1));
    // Gmail going to another email because it was asked to is no sign of anything.
    b.sched.advance(HEARD_MS);
    expect(b.more()).toEqual(['answer opened 1', 'silent 7']);
    b.end();
  });

  it("to the email in the reader, that Gmail leaves it for: until it has, nothing is at hand there any more, for the next change would wait for the list", () => {
    const STAR = { type: 'star', on: true } as const;
    for (const op of [ARCHIVE, { type: 'trash' }, { type: 'read', on: false }] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        const at = `${op.type}, seed ${seed}`;
        const b = bare(box(3), { seed });
        b.readAll();
        b.engine.open(t(2));
        b.sched.drain();
        expect(b.engine.near([t(2)], STAR), at).toBe(true);
        b.more();
        act(b, 7, op, 2);
        b.sched.advance(1);
        for (let ms = 0; !b.log().includes('opened none'); ms++) {
          expect([b.engine.near([t(2)], STAR), ms < PART_MS], at).toEqual([false, true]);
          b.sched.advance(1);
        }
        expect(b.more(), at).not.toContain('left');
        b.end();
      }
    }
  });

  it('to an email that is not in the inbox, right after it came up: Gmail leaves it for its list of all mail, the first time only seconds later, and until then nothing is at hand there, and it is not the user who left', () => {
    const STAR = { type: 'star', on: true } as const;
    for (let seed = 1; seed <= 6; seed++) {
      const b = bare([m(3), { ...m(2), inbox: false }, m(1)], { seed });
      b.readAll();
      b.engine.open(t(2));
      b.hears('answer opened 2');
      b.sched.advance(100);
      expect(b.engine.near([t(2)], STAR), `seed ${seed}`).toBe(true);
      b.more();
      act(b, 7, { type: 'trash' }, 2);
      b.sched.advance(1);
      const from = b.sched.now;
      for (let ms = 0; b.engine.showing() !== null && ms < 5_000; ms++) {
        expect(b.engine.near([t(2)], STAR), `seed ${seed}, ${ms}ms`).toBe(false);
        b.sched.advance(1);
      }
      expect(b.sched.now - from, `seed ${seed}`).toBeGreaterThan(PART_MS);
      b.sched.drain();
      expect(b.more().filter((x) => x === 'left' || x === 'opened none'), `seed ${seed}`).toEqual(['opened none']);
      b.end();
    }
  });

  it('to the email in the reader, that Gmail does not leave although it was to: after a while it is at hand again', () => {
    const b = bare(box(3), { quirks: { dropped: 1 } });
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(PART_MS - 10);
    expect(b.engine.near([t(2)], ARCHIVE)).toBe(false);
    b.sched.advance(20);
    expect([b.engine.near([t(2)], ARCHIVE), b.gmail.opened]).toEqual([true, t(2)]);
    b.end();
  });

  it('to the email in the reader, as the user sends Gmail somewhere else: that is not Gmail showing that it took the press', () => {
    const b = bare(box(3), { quirks: { dropped: 1 } });
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(1);
    b.gmail.visit('sent');
    b.sched.advance(HEARD_MS + 10);
    const said = b.more();
    expect(said.filter((x) => x.startsWith('acked'))).toEqual([]);
    expect(said).toContain('silent 7');
    b.end();
  });

  it('to the email in the reader, as the user goes to another one: that this comes up is not Gmail showing that it took the press', () => {
    for (const op of [ARCHIVE, { type: 'read', on: false }] as const) {
      const b = bare(box(3), { quirks: { dropped: 1 } });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      b.more();
      act(b, 7, op, 2);
      b.sched.advance(1);
      b.gmail.visit(addressOf(t(1)));
      b.sched.advance(HEARD_MS + 10);
      const said = b.more();
      expect(b.gmail.opened, op.type).toBe(t(1));
      expect(said.filter((x) => x.startsWith('acked')), op.type).toEqual([]);
      expect(said, op.type).toContain('silent 7');
      b.end();
    }
  });

  it("to the email in the reader, once the user has sent Gmail on to another one: nothing is pressed over it any more, and the other one comes up", () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    expect(b.engine.near([t(2)], ARCHIVE)).toBe(true);
    b.gmail.visit(addressOf(t(1)));
    b.sched.advance(1);
    // It is still the one on show, and which of the two Gmail's buttons are about by now nobody knows.
    expect([b.gmail.opened, b.engine.showing()]).toEqual([t(2), t(2)]);
    expect(b.engine.near([t(2)], ARCHIVE)).toBe(false);
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.drain();
    expect(b.more()).toEqual(['entered 1', 'refused 7']);
    expect([b.gmail.opened, b.gmail.did]).toEqual([t(1), []]);
    // Up, that one is at hand.
    expect(b.engine.near([t(1)], ARCHIVE)).toBe(true);
    b.end();
  });

  it('to the email in the reader, with an address that Gmail makes nothing of: it is made in the row, once the email is left', () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.gmail.visit('inbox/FMfcgzNothing');
    b.sched.advance(1);
    b.more();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(COME_MS + 10);
    expect(b.more()).toEqual(['refused 7 there']);
    expect(b.gmail.opened).toBe(t(2));
    act(b, 7, ARCHIVE, 2);
    b.hears('told 7');
    expect(b.gmail.did).toEqual([{ cmd: 7, op: ARCHIVE, ids: [t(2)] }]);
    expect(b.gmail.address).toBe('inbox');
    b.end();
  });

  it("to a row, while an email nobody reads any more is still up in Gmail's reader: Gmail is sent to its list first", () => {
    const b = bare(box(3));
    b.readAll();
    b.engine.open(t(2));
    b.sched.drain();
    b.more();
    act(b, 7, ARCHIVE, 1);
    b.hears('told 7');
    expect(b.more()).toEqual(['opened none', 'told 7']);
    expect(b.gmail.address).toBe('inbox');
    expect(b.gmail.box.get(t(1))?.inbox).toBe(false);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(true);
    b.end();
  });

  it("is taken back with Gmail's own Undo: the offer that came for it is pressed, and the conversation is back", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('acked 7 with Undo');
      b.more();
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(1);
      // Told first, whatever shows at once that Gmail took it.
      const first = b.more();
      expect(first[0], `seed ${seed}`).toBe('told 8');
      expect(b.gmail.box.get(t(2))?.inbox).toBe(true);
      expect(b.gmail.did.at(-1)).toEqual({ cmd: 8, op: { type: 'inbox', from: 'archive' }, ids: [t(2)] });
      b.sched.advance(HEARD_MS + 10);
      const said = [...first, ...b.more()];
      expect(said, `seed ${seed}`).toContain('acked 8');
      expect(said, `seed ${seed}`).toContain('news: 2');
      expect(said, `seed ${seed}`).not.toContain('silent 8');
      expect(said, `seed ${seed}`).not.toContain('acked 8 with Undo');
      expect(noticeOf(b.gmail)).toBe('Action undone.');
      b.end();
    }
  });

  it("is taken back while an email is up: Gmail's notice saying so is the answer, with no list on show", () => {
    const b = bare(box(3));
    b.readAll();
    act(b, 7, ARCHIVE, 3);
    b.hears('acked 7 with Undo');
    b.engine.open(t(1));
    b.sched.advance(2000);
    expect(b.gmail.opened).toBe(t(1));
    b.more();
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.sched.advance(HEARD_MS + 10);
    expect(b.more()).toEqual(['told 8', 'acked 8']);
    expect(b.gmail.box.get(t(3))?.inbox).toBe(true);
    expect(b.gmail.opened).toBe(t(1));
    b.end();
  });

  it("is taken back with Gmail's own Undo asked for before Gmail's notice is up: the offer is waited for, and pressed as soon as it has come", () => {
    let waited = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('told 7');
      // z is pressed before Gmail has put its notice up, as often as not.
      if (!undoLink(b.gmail)) waited++;
      b.more();
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(HEARD_MS + 10);
      const said = b.more();
      expect(said, `seed ${seed}`).toContain('acked 7 with Undo');
      expect(said.indexOf('told 8'), `seed ${seed}`).toBeGreaterThan(said.indexOf('acked 7 with Undo'));
      expect(said, `seed ${seed}`).toContain('acked 8');
      expect(said, `seed ${seed}`).not.toContain('refused 8');
      expect(b.gmail.box.get(t(2))?.inbox, `seed ${seed}`).toBe(true);
      expect(b.gmail.did.at(-1), `seed ${seed}`).toEqual({ cmd: 8, op: { type: 'inbox', from: 'archive' }, ids: [t(2)] });
      b.end();
    }
    expect(waited).toBe(12);
  });

  it("is not waited for longer than Gmail's notice can take: where none comes for the change, the Undo is refused once that time is up", () => {
    const b = bare(box(3), { quirks: { noNotice: 1 } });
    b.readAll();
    act(b, 7, ARCHIVE, 2);
    b.hears('told 7');
    b.more();
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.sched.advance(HEARD_MS - 300);
    // The row left, which shows that Gmail archived it: but there is no Undo to press yet.
    expect(b.more()).toEqual(['page whole: 3 1', 'gone: 2', 'acked 7']);
    b.sched.advance(400);
    expect(b.more()).toEqual(['refused 8']);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(false);
    expect(b.gmail.did).toHaveLength(1);
    b.end();
  });

  it("says where the user takes Gmail while its Undo is waited for: an email left with Gmail's own Back is told as left then, not when the wait is over", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const b = bare(box(4), { seed, quirks: { noNotice: 1 } });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('told 7');
      b.engine.open(t(1));
      b.hears('answer opened 1');
      b.more();
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(200);
      b.gmail.back();
      b.sched.advance(600);
      // No notice has come, and the time for one is not up: the Undo is still waited for.
      expect(b.more(), `seed ${seed}`).toEqual(['left']);
      b.hears('refused 8');
      b.end();
    }
  });

  it("is not taken back with Gmail's Undo once Gmail was told something else: that Undo is for the last thing it was told", () => {
    const b = bare(box(4));
    b.readAll();
    act(b, 7, ARCHIVE, 2);
    b.hears('acked 7 with Undo');
    act(b, 8, ARCHIVE, 3);
    b.sched.advance(1);
    b.more();
    b.gmail.cmd = 9;
    b.engine.undo(9, 7);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 9']);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(false);
    expect(b.gmail.box.get(t(3))?.inbox).toBe(false);
    b.end();
  });

  it("is not taken back with Gmail's Undo once the notice has gone, whether or not its words are still in the page", () => {
    let kept = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('acked 7 with Undo');
      b.until(() => !undoLink(b.gmail));
      if (b.gmail.doc.getElementById('link_undo')) kept++;
      b.more();
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(10);
      expect(b.more(), `seed ${seed}`).toEqual(['refused 8']);
      expect(b.gmail.box.get(t(2))?.inbox, `seed ${seed}`).toBe(false);
      b.end();
    }
    // (In some of the runs Gmail left the notice's words, and its Undo, in the page out of sight.)
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(12);
  });

  it("is not taken back with Gmail's Undo for another command than the one the offer came for", () => {
    const b = bare(box(3));
    b.readAll();
    act(b, 7, ARCHIVE, 2);
    b.hears('acked 7 with Undo');
    b.more();
    b.gmail.cmd = 9;
    b.engine.undo(9, 6);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 9']);
    expect(b.gmail.box.get(t(2))?.inbox).toBe(false);
    b.end();
  });

  it("whose Undo Gmail did not take: the notice going away by itself is not Gmail saying that it took it back", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('acked 7 with Undo');
      // Late: the notice has little time left.
      b.sched.advance(6000);
      expect(undoLink(b.gmail), `seed ${seed}`).not.toBeNull();
      b.more();
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(HEARD_MS + 10);
      expect(b.more(), `seed ${seed}`).toEqual(['told 8', 'slow 8', 'silent 8']);
      expect(b.gmail.box.get(t(2))?.inbox, `seed ${seed}`).toBe(false);
      b.end();
    }
  });

  it('taken back while its row had left a list that was not on show since: the row missing there for a moment more is not the conversation leaving', () => {
    let lagged = 0;
    for (let seed = 1; seed <= 40; seed++) {
      // One page holds the whole inbox, and the last row is archived: where it went is for Gmail's count to say.
      const b = bare(box(4), { seed });
      b.readAll();
      // (An email Gmail has shown before comes up within a moment.)
      b.engine.open(t(3));
      b.sched.drain();
      b.engine.close();
      b.sched.drain();
      act(b, 7, ARCHIVE, 1);
      b.until(() => !b.gmail.rowEl(t(1)));
      // Before the count has stood long enough, the email is opened: the list is not looked at any more.
      b.engine.open(t(3));
      b.until(() => b.gmail.opened === t(3));
      expect(b.log().filter((x) => x.startsWith('gone')), `seed ${seed}`).toEqual([]);
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7 && ev.undo));
      b.sched.advance(LOOK_MS);
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.hears('told 8');
      b.sched.advance(500);
      b.more();
      b.engine.close();
      b.hears('answer opened none');
      if (!b.gmail.rowEl(t(1))) lagged++;
      b.sched.drain();
      const said = b.more();
      expect(said.filter((x) => x.startsWith('gone')), `seed ${seed}`).toEqual([]);
      expect(said, `seed ${seed}`).toContain('news: 1');
      expect(b.gmail.box.get(t(1))?.inbox, `seed ${seed}`).toBe(true);
      b.end();
    }
    // (The scene is about a list that is behind when it comes back on show: in some of the runs it was.)
    expect(lagged).toBeGreaterThan(0);
  });

  it.each([
    ['in the middle of the list', 2],
    ['at its end', 1],
  ])('taken back while an email was up that came on show in the very moment the row left the list: when the email is closed, the row missing there for a moment more is not the conversation leaving (a row %s)', (_where, n) => {
    /** Conversation `n` is archived, and `wait` ms later an email is asked for that comes up within a moment. */
    const archived = (seed: number, wait: number | null) => {
      const b = bare(box(4), { seed });
      b.readAll();
      b.engine.open(t(3));
      b.sched.drain();
      b.engine.close();
      b.sched.drain();
      b.more();
      act(b, 7, ARCHIVE, n);
      b.sched.advance(1);
      const from = b.sched.now;
      if (wait === null) return { b, from };
      b.sched.advance(wait);
      b.engine.open(t(3));
      return { b, from };
    };
    /** How long it takes until `is` holds, to the millisecond. */
    const time = ({ b, from }: ReturnType<typeof archived>, is: (b: ReturnType<typeof bare>) => boolean): number => {
      while (!is(b)) b.sched.advance(1);
      const ms = b.sched.now - from;
      b.end();
      return ms;
    };
    let lagged = 0;
    for (let seed = 1; seed <= 30; seed++) {
      // The same seed takes the same times: the email is asked for so that both come together.
      const leaves = time(archived(seed, null), (b) => !b.gmail.rowEl(t(n)));
      const comes = time(archived(seed, 0), (b) => b.gmail.opened === t(3));
      if (comes > leaves) continue;
      const { b } = archived(seed, leaves - comes);
      // (Gmail does both in one go: whoever watches the page is told after both, and not in between.)
      b.sched.next = (fn) => b.sched.after(0, fn);
      b.until(() => b.gmail.opened === t(3));
      b.sched.next = Sched.prototype.next;
      expect(b.gmail.rowEl(t(n)), `seed ${seed}`).toBeUndefined();
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7 && ev.undo));
      // The engine never saw the list without the row.
      expect(b.more().filter((x) => x.startsWith('page')), `seed ${seed}`).toEqual([]);
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.hears('told 8');
      b.sched.advance(500);
      b.engine.close();
      b.hears('answer opened none');
      if (!b.gmail.rowEl(t(n))) lagged++;
      b.until(() => b.said.slice(-3).some((ev) => short(ev) === `news: ${n}`));
      expect(b.more().filter((x) => x.startsWith('gone')), `seed ${seed}`).toEqual([]);
      // Once it is back, it is told as gone as ever when it is archived somewhere else, also before the list is loaded afresh.
      const presses = b.gmail.presses;
      b.gmail.elsewhere(t(n), ARCHIVE);
      b.gmail.catchUp();
      b.hears(`gone: ${n}`, 1000);
      expect(b.gmail.presses, `seed ${seed}`).toBe(presses);
      b.end();
    }
    // (In some of the runs the list was behind when it came back on show.)
    expect(lagged).toBeGreaterThan(0);
  });

  it('taken back before its row had left the list, and then made again: the row leaving now is the conversation leaving', () => {
    let stood = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = bare(box(4), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7 && ev.undo));
      if (b.gmail.rowEl(t(2)) && !b.log().includes('gone: 2')) {
        stood++;
        b.gmail.cmd = 8;
        b.engine.undo(8, 7);
        b.sched.advance(500);
        expect(b.gmail.rowEl(t(2)), `seed ${seed}`).toBeDefined();
        b.more();
        act(b, 9, ARCHIVE, 2);
        b.hears('gone: 2', 1000);
      }
      b.end();
    }
    expect(stood).toBeGreaterThan(0);
  });

  it("whose Undo Gmail did not take, while the row of the email archived in the reader still stands in the list Gmail kept: that row is not the conversation being back", () => {
    let stood = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = bare(box(4), { seed });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      act(b, 7, ARCHIVE, 2);
      b.hears('opened none');
      b.until(() => !!undoLink(b.gmail) || !b.gmail.rowEl(t(2)), 3000);
      const here = !!b.gmail.rowEl(t(2)) && !!undoLink(b.gmail);
      b.sched.advance(LOOK_MS);
      b.more();
      if (here && b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7 && ev.undo)) {
        stood++;
        b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
        b.gmail.cmd = 8;
        b.engine.undo(8, 7);
        b.sched.advance(HEARD_MS + 10);
        const said = b.more();
        expect(said.filter((x) => x.startsWith('acked')), `seed ${seed}`).toEqual([]);
        expect(said, `seed ${seed}`).toContain('silent 8');
        expect(b.gmail.box.get(t(2))?.inbox, `seed ${seed}`).toBe(false);
      }
      b.end();
    }
    expect(stood).toBeGreaterThan(0);
  });

  it('to a row that Gmail did not take: once the list is loaded afresh, that row is believed again', () => {
    for (const how of ['read', 'refresh'] as const) {
      const b = bare(box(3), { quirks: { dropped: 1 } });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('silent 7');
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 0 };
      if (how === 'read') b.readAll();
      else {
        b.engine.freshen();
        b.sched.drain();
      }
      b.more();
      // Marked read somewhere else: the row, Gmail's same one as before, says so.
      b.gmail.elsewhere(t(2), { type: 'read', on: true });
      b.gmail.catchUp();
      b.sched.advance(500);
      expect(b.more(), how).toContain('news: 2');
      b.end();
    }
  });

  it("is not taken back with an Undo the engine did not see come for it: one that was up before, or one the user's own doing brought", () => {
    const b = bare(box(4), { quirks: { noNotice: 1 } });
    b.readAll();
    act(b, 7, ARCHIVE, 2);
    b.sched.advance(HEARD_MS + 10);
    // The user archives another one with Gmail's own button: its notice, with Undo, is not the command's.
    b.gmail.quirks = { ...b.gmail.quirks, noNotice: 0 };
    b.gmail.cmd = 0;
    click(b.gmail.rowEl(t(4))!.querySelector('li.brq')!);
    b.until(() => !!undoLink(b.gmail));
    b.sched.advance(LOOK_MS * 2);
    b.more();
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 8']);
    expect(b.gmail.box.get(t(4))?.inbox).toBe(false);
    b.end();
  });

  it.each([
    [0, 7],
    [1, 7],
    [50, 7],
    [150, 5],
    [400, 3],
    [1000, 1],
    [1700, 0],
  ])("asked for %sms after the one before, whose notice from Gmail is still to come, is told in the very look that finds that notice up, and Gmail's Undo is then for the later one", (gap, least) => {
    let waited = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const at = `${gap}ms between the two, seed ${seed}`;
      const b = bare(box(5), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('told 7');
      b.sched.advance(gap);
      if (!undoLink(b.gmail)) waited++;
      b.more();
      /** Whether the first one's notice was up as the second was told, and for how many ms it had been. */
      let up: boolean | null = null;
      let stood = 0;
      b.hear((ev) => {
        if (ev.type === 'told' && ev.cmd === 8) up = !!undoLink(b.gmail);
      });
      act(b, 8, ARCHIVE, 4);
      while (up === null) {
        if (undoLink(b.gmail)) stood++;
        expect(stood, at).toBeLessThanOrEqual(LOOK_MS + 1);
        b.sched.advance(1);
      }
      expect(up, at).toBe(true);
      const before = b.log();
      expect(before.indexOf('told 8'), at).toBeGreaterThan(before.indexOf('acked 7 with Undo'));
      expect(before, at).toContain('acked 7 with Undo');
      b.hears('acked 8 with Undo');
      b.gmail.cmd = 9;
      b.engine.undo(9, 8);
      b.sched.advance(HEARD_MS + 10);
      expect(b.more(), at).toContain('told 9');
      expect(b.gmail.did.map((d) => `${d.cmd} ${d.op.type} ${nums(d.ids)}`), at).toEqual(['7 archive 2', '8 archive 4', '9 inbox 4']);
      b.end();
    }
    expect(waited).toBeGreaterThanOrEqual(least);
  });

  it('asked for while the one before gets no notice from Gmail is told once the time for that notice is up, not before and not much later: to a row, or to the email in the reader', () => {
    for (const quirks of [{ noNotice: 1 }, { dropped: 1 }]) {
      for (const reader of [false, true]) {
        const at = `${JSON.stringify(quirks)}, ${reader ? 'in the reader' : 'a row'}`;
        const b = bare(box(4), { quirks });
        b.readAll();
        act(b, 7, ARCHIVE, 2);
        b.hears('told 7');
        const told = b.sched.now;
        if (reader) {
          b.engine.open(t(3));
          b.hears('answer opened 3');
        }
        b.gmail.quirks = { ...b.gmail.quirks, dropped: 0 };
        const did = b.gmail.did.length;
        act(b, 8, ARCHIVE, 3);
        b.sched.advance(told + HEARD_MS - 10 - b.sched.now);
        expect(b.log(), at).not.toContain('told 8');
        expect(b.gmail.did, at).toHaveLength(did);
        b.sched.advance(20);
        expect(b.log(), at).toContain('told 8');
        expect(b.log().includes('silent 7'), at).toBe('dropped' in quirks);
        expect(b.gmail.did.at(-1), at).toEqual({ cmd: 8, op: ARCHIVE, ids: [t(3)] });
        b.end();
      }
    }
  });

  it("says where the user takes Gmail while it waits for its turn: an email left with Gmail's own Back is told as left then, not when the wait is over", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const b = bare(box(4), { seed, quirks: { noNotice: 1 } });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('told 7');
      b.engine.open(t(1));
      b.hears('answer opened 1');
      b.more();
      act(b, 8, ARCHIVE, 3);
      b.sched.advance(200);
      b.gmail.back();
      b.sched.advance(600);
      // No notice has come for the first, and the time for one is not up: the second still waits.
      expect(b.more(), `seed ${seed}`).toEqual(['left']);
      b.hears('told 8');
      expect(b.gmail.box.get(t(3))?.inbox, `seed ${seed}`).toBe(false);
      b.end();
    }
  });

  it('that waits for its turn as the user goes somewhere else in Gmail is made when the inbox is back, however long that takes', () => {
    const b = bare(box(4), { quirks: { noNotice: 1 } });
    b.readAll();
    act(b, 7, ARCHIVE, 2);
    b.hears('told 7');
    act(b, 8, ARCHIVE, 3);
    b.sched.advance(100);
    b.gmail.visit('sent');
    b.sched.advance(START_MS * 3);
    expect(b.gmail.address).toBe('sent');
    expect(b.gmail.did).toHaveLength(1);
    b.gmail.visit('inbox');
    b.hears('told 8');
    expect(b.log()).not.toContain('refused 8');
    expect(b.gmail.box.get(t(3))?.inbox).toBe(false);
    b.end();
  });

  it("asked for right after Gmail's Undo was pressed waits for nothing: the notice that answers an Undo offers none", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const b = bare(box(4), { seed });
      b.readAll();
      act(b, 7, ARCHIVE, 2);
      b.hears('acked 7 with Undo');
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.hears('told 8');
      b.more();
      act(b, 9, ARCHIVE, 3);
      b.sched.advance(1);
      expect(b.more(), `seed ${seed}`).toContain('told 9');
      // The Undo that comes next is for this change.
      b.hears('acked 9 with Undo');
      expect(b.gmail.did.map((d) => `${d.cmd} ${d.op.type} ${nums(d.ids)}`), `seed ${seed}`).toEqual(['7 archive 2', '8 inbox 2', '9 archive 3']);
      b.end();
    }
  });

  it("whose Undo Gmail did not take, with another change made and taken back right after it: Gmail's answer to the second Undo is not one to the first", () => {
    const READ = { type: 'read', on: true } as const;
    for (let seed = 1; seed <= 12; seed++) {
      const at = `seed ${seed}`;
      const b = bare(box(4), { seed });
      b.readAll();
      act(b, 7, READ, 2);
      b.hears('acked 7 with Undo');
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.hears('told 8');
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 0 };
      act(b, 9, READ, 3);
      b.hears('acked 9 with Undo');
      b.gmail.cmd = 10;
      b.engine.undo(10, 9);
      b.sched.advance(HEARD_MS * 2);
      expect(b.log(), at).toContain('acked 10');
      expect(b.log(), at).toContain('silent 8');
      expect(b.log(), at).not.toContain('acked 8');
      expect([2, 3].map((n) => b.gmail.box.get(t(n))!.unread), at).toEqual([false, true]);
      b.end();
    }
  });

  it("holds Gmail's Refresh back while its Undo is on offer: Refresh would take the offer away", () => {
    const b = bare(box(3));
    b.readAll();
    const presses = b.gmail.presses;
    act(b, 7, ARCHIVE, 2);
    b.hears('acked 7 with Undo');
    b.engine.freshen();
    b.sched.advance(3000);
    expect(b.gmail.presses).toBe(presses);
    expect(undoLink(b.gmail)).not.toBeNull();
    // Once the notice has gone, the list is brought up to date.
    b.sched.drain();
    expect(undoLink(b.gmail)).toBeNull();
    expect(b.gmail.presses).toBe(presses + 1);
    b.end();
  });

  it("holds Gmail's Refresh back while Gmail has yet to answer a change: its notice is not to be taken away as it comes", () => {
    let late = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const b = bare(box(3), { seed });
      b.readAll();
      b.engine.open(t(2));
      b.sched.drain();
      const presses = b.gmail.presses;
      act(b, 7, ARCHIVE, 2);
      // Gmail leaves its reader: the list it kept is behind from then on, and Refresh is wanted.
      b.hears('opened none');
      if (!undoLink(b.gmail)) late++;
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7 && ev.undo));
      expect(b.gmail.presses, `seed ${seed}`).toBe(presses);
      // Once the offer has gone, the list is brought up to date.
      b.sched.drain();
      expect(b.gmail.presses, `seed ${seed}`).toBe(presses + 1);
      b.end();
    }
    // (In some of the runs the notice came only after the reader was left.)
    expect(late).toBeGreaterThan(0);
  });

  it('with the core in it: the row leaves our list at once, the command is done when Gmail shows it, and z brings the mail back through Gmail', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = full(box(4), { seed });
      w.core.move(1);
      const c = w.core.act(ARCHIVE)!;
      expect(w.core.rows(), `seed ${seed}`).toEqual([t(4), t(2), t(1)]);
      expect(w.core.view.cursor).toBe(t(2));
      w.sched.advance(HEARD_MS);
      expect(c.state, `seed ${seed}`).toBe('done');
      expect(w.gmail.box.get(t(3))?.inbox).toBe(false);
      const back = w.core.undo()!;
      expect(w.core.rows(), `seed ${seed}`).toEqual([t(4), t(3), t(2), t(1)]);
      w.sched.advance(HEARD_MS + 10);
      expect(back.state, `seed ${seed}`).toBe('done');
      expect(w.gmail.box.get(t(3))?.inbox, `seed ${seed}`).toBe(true);
      expect(w.calls.filter((x) => x.type === 'undo'), `seed ${seed}`).toHaveLength(1);
      expect(w.calls.filter((x) => x.type === 'read'), `seed ${seed}`).toHaveLength(1);
      w.sched.drain();
      expect(w.runner.idle(), `seed ${seed}`).toBe(true);
      expect(w.core.rows(), `seed ${seed}`).toEqual([t(4), t(3), t(2), t(1)]);
      w.dispose();
    }
  });

  it('with the core in it, while reading: the email is archived, Gmail leaves it, and the next one is opened and read on', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = full(box(4), { seed });
      w.core.move(1);
      w.core.open();
      w.sched.drain();
      expect(w.gmail.opened).toBe(t(3));
      const c = w.core.act(ARCHIVE)!;
      expect(w.core.view.open, `seed ${seed}`).toBe(t(2));
      w.sched.drain();
      expect(c.state, `seed ${seed}`).toBe('done');
      expect(w.gmail.box.get(t(3))?.inbox, `seed ${seed}`).toBe(false);
      expect(w.core.view.open, `seed ${seed}`).toBe(t(2));
      expect(w.gmail.opened, `seed ${seed}`).toBe(t(2));
      expect(w.runner.showing(), `seed ${seed}`).toBe(t(2));
      expect(w.gmail.backLeadsToList(), `seed ${seed}`).toBe(true);
      expect(log(w), `seed ${seed}`).not.toContain('left');
      w.dispose();
    }
  });

  it('with the core in it: a change Gmail did not take is found out by reading the inbox, and made on the second try', () => {
    const w = full(box(3), { quirks: { dropped: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.advance(HEARD_MS + 10);
    expect(c.state).toBe('checking');
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    w.sched.drain();
    expect(c.state).toBe('done');
    expect(c.tries).toBe(2);
    expect(w.gmail.box.get(t(3))?.inbox).toBe(false);
    expect(w.core.rows()).toEqual([t(2), t(1)]);
    expect(w.core.failures()).toEqual([]);
    w.dispose();
  });

  it('with the core in it: z after Gmail\'s notice has gone brings the mail back all the same, on our screen at once and in Gmail in the end, unread as it was', () => {
    const w = full(box(3));
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect([c.state, undoLink(w.gmail)]).toEqual(['done', null]);
    const back = w.core.undo()!;
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    w.sched.drain();
    expect(back.state).toBe('done');
    expect(w.core.failures()).toEqual([]);
    expect(w.core.rows()).toEqual([t(3), t(2), t(1)]);
    expect(w.gmail.box.get(t(3))).toMatchObject({ inbox: true, unread: true });
    expect(w.core.facts(t(3))).toMatchObject({ inbox: true, unread: true });
    w.dispose();
  });
});

describe('a delete', () => {
  const TRASH = { type: 'trash' } as const;
  const act = (b: ReturnType<typeof bare>, cmd: number, ...ns: number[]): void => {
    b.gmail.cmd = cmd;
    b.engine.act(cmd, TRASH, ns.map(t), 9);
  };
  /** Read and at rest, with nothing said yet. */
  const ready = (o: Options = {}): ReturnType<typeof bare> => {
    const b = bare(box(6), o);
    b.readAll();
    b.more();
    return b;
  };
  const did = (b: ReturnType<typeof bare>): string[] => b.gmail.did.map((d) => `${d.cmd} ${d.op.type} ${nums(d.ids)}`);
  const inTrash = (b: ReturnType<typeof bare>): string => nums(b.gmail.order.filter((id) => b.gmail.box.get(id)!.trash));
  const noticeOf = (b: ReturnType<typeof bare>): string | null => b.gmail.doc.querySelector('.b8.UC.bAp .bAq')?.textContent ?? null;

  it("is made with Gmail's own Delete, on the row or, for several, once in the list's toolbar: Gmail's one Undo brings all of them back from Trash", () => {
    for (const [ns, words] of [[[3], 'Conversation moved to Trash.'], [[5, 3, 2], '3 conversations moved to Trash.']] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const at = `${ns.join(' ')}, seed ${seed}`;
        const b = ready({ seed });
        act(b, 7, ...ns);
        b.sched.advance(1);
        // Told, and nothing before it that shows the change.
        expect(b.more(), at).toEqual(['told 7']);
        expect(did(b), at).toEqual([`7 trash ${ns.join(' ')}`]);
        b.sched.advance(HEARD_MS + 10);
        const said = b.more();
        expect(said, at).toContain(`gone: ${ns.join(' ')}`);
        expect(said.filter((x) => x.startsWith('acked')).at(-1), at).toBe('acked 7 with Undo');
        expect([inTrash(b), noticeOf(b), b.gmail.ticks()], at).toEqual([ns.join(' '), words, []]);
        b.gmail.cmd = 8;
        b.engine.undo(8, 7);
        b.sched.advance(HEARD_MS + 10);
        expect(b.more(), at).toContain('acked 8');
        expect([did(b)[1], inTrash(b), b.gmail.ticks()], at).toEqual([`8 inbox ${ns.join(' ')}`, '', []]);
        expect(b.gmail.outOfSight, at).toEqual([]);
        b.end();
      }
    }
  });

  it('is said to be made when its row leaves the list, also before the notice is up', () => {
    const b = ready({ seed: 1 });
    act(b, 7, 3);
    b.until(() => !b.gmail.rowEl(t(3)) && b.said.some((ev) => ev.type === 'gone'));
    expect(undoLink(b.gmail)).toBeNull();
    expect(b.more()).toEqual(['told 7', 'page whole: 6 5 4 2 1', 'gone: 3', 'acked 7']);
    b.end();
  });

  it("to the email in Gmail's reader is made with the reader's toolbar: Gmail leaves the reader by itself, and the row it kept tells nothing meanwhile", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const at = `seed ${seed}`;
      const b = ready({ seed });
      b.engine.open(t(3));
      b.sched.drain();
      b.more();
      act(b, 7, 3);
      b.sched.advance(1);
      expect([b.more(), inTrash(b)], at).toEqual([['told 7'], '3']);
      // The next request is not begun while Gmail is on its way out.
      b.engine.open(t(2));
      b.hears('answer opened 2');
      const said = b.more();
      // (By Gmail leaving its reader, or by the notice where that was the first to come.)
      expect(said.some((x) => x.startsWith('acked 7')), at).toBe(true);
      expect(said, at).not.toContain('left');
      expect(said, at).not.toContain('news: 3');
      expect(said.indexOf('opened none'), at).toBeGreaterThanOrEqual(0);
      expect(said.indexOf('opened none'), at).toBeLessThan(said.indexOf('answer opened 2'));
      b.end();
    }
  });

  it('to a row Gmail still changes before it takes it out (the email was read a moment ago, and turns read in the list): the row tells nothing', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const at = `seed ${seed}`;
      const b = ready({ seed });
      b.engine.open(t(3));
      b.sched.drain();
      b.engine.close();
      b.hears('answer opened none');
      b.more();
      act(b, 7, 3);
      b.sched.drain();
      const said = b.more();
      expect(said.slice(said.indexOf('told 7')), at).not.toContain('news: 3');
      expect(said, at).toContain('gone: 3');
      b.end();
    }
  });

  it('of mail archived just before, which Gmail does not take: its row leaves for the archive, and that is no answer to the delete', () => {
    let stood = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const at = `seed ${seed}`;
      const b = ready({ seed });
      // (The notice is there before the row has left: seen live 0.13s after the press, and the row up to 0.3s.)
      b.gmail.noticeMs = [1, 2];
      b.gmail.cmd = 7;
      b.engine.act(7, { type: 'archive' }, [t(3)], 9);
      b.until(() => b.said.some((ev) => ev.type === 'acked'), 40);
      if (!b.gmail.rowEl(t(3))) {
        b.end();
        continue;
      }
      stood++;
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
      act(b, 8, 3);
      b.sched.advance(HEARD_MS + 10);
      const said = b.more();
      expect(said.filter((x) => /^(told|gone|acked|silent)/.test(x)), at).toEqual(['told 7', 'acked 7 with Undo', 'told 8', 'gone: 3', 'silent 8']);
      expect(inTrash(b), at).toBe('');
      b.end();
    }
    expect(stood).toBeGreaterThan(6);
  });

  it('of mail that was archived and brought back since: that its row leaves says it again', () => {
    const b = ready({ seed: 1 });
    b.gmail.cmd = 7;
    b.engine.act(7, { type: 'archive' }, [t(3)], 9);
    b.sched.advance(2500);
    b.gmail.cmd = 8;
    b.engine.undo(8, 7);
    b.sched.drain();
    expect(b.more()).toContain('news: 3');
    act(b, 9, 3);
    b.hears('gone: 3');
    expect([b.more().slice(-2), undoLink(b.gmail)]).toEqual([['gone: 3', 'acked 9'], null]);
    b.end();
  });

  it('and with the core in it such mail is deleted in the end, and not called deleted before', () => {
    const w = full(box(3));
    w.gmail.noticeMs = [1, 2];
    w.core.act({ type: 'archive' });
    w.sched.advance(10);
    expect(w.gmail.rowEl(t(3))).toBeTruthy();
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    const c = w.core.actOn([t(3)], TRASH)!;
    w.sched.advance(HEARD_MS + 10);
    expect([c.state, w.gmail.box.get(t(3))!.trash]).not.toEqual(['done', false]);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    w.sched.drain();
    expect([c.state, c.tries, w.gmail.box.get(t(3))!.trash]).toEqual(['done', 2, true]);
    w.dispose();
  });

  it('with the core in it: one Gmail did not take is found out by reading the inbox, and made on the second try', () => {
    const w = full(box(3), { quirks: { dropped: 1 } });
    const c = w.core.act(TRASH)!;
    w.sched.advance(HEARD_MS + 10);
    expect(c.state).toBe('checking');
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    w.sched.drain();
    expect([c.state, c.tries]).toEqual(['done', 2]);
    expect(w.gmail.box.get(t(3))).toMatchObject({ inbox: false, trash: true });
    expect(w.core.rows()).toEqual([t(2), t(1)]);
    expect(w.core.failures()).toEqual([]);
    w.dispose();
  });
});

describe('a star', () => {
  const STAR = { type: 'star', on: true } as const;
  const UNSTAR = { type: 'star', on: false } as const;
  const ON = { starred: true };
  /** Read and at rest, with nothing said yet. What of stars the user has set in Gmail: how many kinds, and whether its keys are on. */
  function ready(mails: readonly Facts[], o: Options & { keys?: boolean; kinds?: number } = {}) {
    const b = bare(mails, o);
    b.gmail.keys = !!o.keys;
    b.gmail.kinds = o.kinds ?? 1;
    b.readAll();
    b.more();
    /** What the engine did to Gmail's stars, oldest first: "click 3" for each click on one, "s" for each press of that key. None of it while a row is ticked. */
    const presses: string[] = [];
    const press = (what: string): void => void presses.push(what + (b.gmail.ticks().length ? ' with rows ticked' : ''));
    b.gmail.doc.addEventListener('click', (e) => {
      const star = (e.target as Element).closest('td.apU');
      if (star) press('click ' + star.closest('tr')!.querySelector('[data-thread-id]')!.getAttribute('data-thread-id')!.replace('#thread-f:', ''));
      const message = (e.target as Element).closest('[data-star]')?.closest('.adn');
      if (message) press('click message ' + ([...message.parentElement!.children].indexOf(message) + 1));
    });
    b.gmail.doc.addEventListener('keydown', (e) => press(e.key));
    return Object.assign(b, {
      presses,
      /** When a star was last asked for. */
      pressedAt: 0,
      ask(cmd: number, op: typeof STAR | typeof UNSTAR, ...ns: number[]): void {
        this.pressedAt = b.sched.now;
        b.gmail.cmd = cmd;
        b.gmail.asked = ns.map(t);
        b.engine.act(cmd, op, ns.map(t), 9);
      },
      /** What was said since this was last asked, but for what Gmail's rows are now. */
      answers: (): string[] => b.more().filter((x) => !/^(page|news)/.test(x)),
      /** What Gmail did, by the command it was told under. */
      did: (): string => b.gmail.did.map((d) => `${d.cmd} ${d.op.type === 'star' && !d.op.on ? 'unstar' : d.op.type} ${nums(d.ids)}`).join(', '),
      starred: (): string => nums(b.gmail.order.filter((id) => b.gmail.box.get(id)!.starred)),
      kind: (n: number): string | null | undefined => b.gmail.box.get(t(n))!.star,
      /** Nothing of ours is left on Gmail's page, nothing went to a list nobody sees, and Gmail gave no notice. */
      clean: (): boolean => !b.gmail.ticks().length && !b.gmail.outOfSight.length && !b.gmail.doc.querySelector('.b8.UC.bAp'),
    });
  }

  it('is put on by one click on the star of each row, and Gmail is told that moment: the rows prove it, there is no notice and no Undo', () => {
    for (const ns of [[3], [5, 3, 2]]) {
      for (let seed = 1; seed <= 12; seed++) {
        const at = `${ns.join(' ')}, seed ${seed}`;
        const b = ready(box(6), { seed });
        b.ask(7, STAR, ...ns);
        b.sched.advance(1);
        expect([b.more(), b.presses, b.did()], at).toEqual([['told 7'], ns.map((n) => `click ${n}`), ns.map((n) => `7 star ${n}`).join(', ')]);
        b.sched.advance(400);
        const said = b.more();
        expect(said.at(-1), at).toBe('acked 7');
        b.sched.drain();
        expect(b.more(), at).toEqual([]);
        expect([b.starred(), b.clean(), b.presses.length], at).toEqual([ns.join(' '), true, ns.length]);
        b.end();
      }
    }
  });

  it('holds nothing up: the next change is told right after it, and the Undo that comes is that one\'s', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const b = ready(box(6), { seed });
      b.ask(7, STAR, 3);
      b.sched.advance(1);
      b.gmail.cmd = 8;
      b.engine.act(8, { type: 'archive' }, [t(5)], 9);
      b.sched.advance(1);
      expect([b.more(), b.did()], `seed ${seed}`).toEqual([['told 7', 'told 8'], '7 star 3, 8 archive 5']);
      b.sched.advance(HEARD_MS + 10);
      const said = b.more().filter((x) => x.startsWith('acked') || x.startsWith('silent'));
      expect(said.filter((x) => x !== 'acked 8').sort(), `seed ${seed}`).toEqual(['acked 7', 'acked 8 with Undo']);
      b.end();
    }
  });

  it('has no Undo of Gmail\'s to press: asked for one, the engine says so at once, also while an older one is still on offer', () => {
    const b = ready(box(6), { seed: 2 });
    b.gmail.cmd = 7;
    b.engine.act(7, { type: 'archive' }, [t(5)], 9);
    b.hears('acked 7 with Undo');
    b.more();
    b.ask(8, STAR, 3);
    b.sched.advance(1);
    b.engine.undo(9, 8);
    b.sched.advance(1);
    expect(b.more()).toEqual(['told 8', 'refused 9']);
    b.sched.drain();
    expect([b.did(), nums(b.gmail.order.filter((id) => b.gmail.box.get(id)!.inbox))]).toEqual(['7 archive 5, 8 star 3', '6 4 3 2 1']);
    b.end();
  });

  it('is not put on, and nothing is clicked, where not every row of the change is there without one', () => {
    const mails = box(8).map((f) => (f.id === t(6) ? { ...f, ...ON } : f));
    const b = ready(mails, { page: 4 });
    // One has a star already (a further click would take it off, or bring the next kind); one is on another page.
    // (By itself that one is found by its id: byId.test.ts.)
    for (const [cmd, op, ns] of [[7, STAR, [6]], [8, STAR, [7, 6]], [10, STAR, [7, 2]], [11, UNSTAR, [7]], [12, UNSTAR, [6, 7]], [13, UNSTAR, [6, 2]]] as const) {
      b.ask(cmd, op, ...ns);
      b.sched.advance(10);
      expect(b.more(), `${op.on} ${ns.join(' ')}`).toEqual([`refused ${cmd}`]);
    }
    b.sched.drain();
    expect([b.presses, b.starred(), b.clean()]).toEqual([[], '6', true]);
    b.end();
  });

  it('is not touched while rows are still ticked for the change before: Gmail does not take every click that is to take such a tick off', () => {
    let waited = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const b = ready(box(6), { seed, quirks: { unticked: 0.6 } });
      b.gmail.cmd = 7;
      b.engine.act(7, { type: 'read', on: true }, [t(5), t(4)], 9);
      b.hears('told 7');
      b.ask(8, STAR, 3);
      // Gmail has answered the change before, and a tick still stands.
      b.until(() => {
        if (b.said.some((ev) => short(ev) === 'acked 7 with Undo') && b.gmail.ticks().length) waited++;
        return b.said.some((ev) => 'cmd' in ev && ev.cmd === 8);
      });
      b.sched.drain();
      expect([b.presses, b.did()], `seed ${seed}`).toEqual([['click 3'], '7 read 5 4, 8 star 3']);
      b.end();
    }
    expect(waited).toBeGreaterThan(0);
  });

  describe("of the email in Gmail's reader", () => {
    type O = Options & { keys?: boolean; kinds?: number; messages?: boolean[]; strange?: boolean };
    /** The email 3 is up, and has a star where one is to come off. `messages`: it has several, and which of them have one. */
    function up(op: typeof STAR | typeof UNSTAR, { messages, strange, ...o }: O = {}) {
      const b = ready(box(4).map((f) => ({ ...f, starred: !op.on })), { keys: true, ...o });
      if (messages) b.gmail.messages.set(t(3), messages);
      b.gmail.strangeHeads = !!strange;
      b.engine.open(t(3));
      b.sched.drain();
      b.more();
      return b;
    }
    const made = (op: typeof STAR | typeof UNSTAR): string => `7 ${op.on ? '' : 'un'}star 3`;

    it("is put on, or taken off, by Gmail's own key, there and then: the star in its head is the proof, and the email stays up", () => {
      for (const op of [STAR, UNSTAR]) {
        for (let seed = 1; seed <= 8; seed++) {
          const kinds = 1 + (seed % 3);
          const b = up(op, { seed, kinds });
          b.ask(7, op, 3);
          b.sched.advance(1);
          // (Its star was last pressed long ago: one key takes any kind off.)
          const keys = ['s'];
          expect([b.more(), b.presses, b.did()], `seed ${seed}`).toEqual([['told 7', 'acked 7'], keys, made(op)]);
          b.sched.drain();
          expect([b.more(), b.gmail.opened, b.presses, b.clean()], `seed ${seed}`).toEqual([[], t(3), keys, true]);
          b.engine.close();
          b.sched.drain();
          expect(b.gmail.homeRow(t(3))!.querySelector('.T-KT')!.classList.contains('aXw'), `seed ${seed}`).toBe(!op.on);
          b.end();
        }
      }
    });

    it("is made by one click on the star in its head where Gmail's keys are turned off", () => {
      for (const op of [STAR, UNSTAR]) {
        for (let seed = 1; seed <= 8; seed++) {
          const b = up(op, { seed, keys: false });
          b.ask(7, op, 3);
          b.sched.advance(KEY_MS - 1);
          expect([b.more(), b.presses], `seed ${seed}`).toEqual([[], ['s']]);
          b.sched.advance(LOOK_MS + 2);
          expect([b.more(), b.presses, b.did()], `seed ${seed}`).toEqual([['told 7', 'acked 7'], ['s', 'click message 1'], made(op)]);
          b.sched.drain();
          expect([b.more(), b.gmail.opened, b.presses.length, b.clean()], `seed ${seed}`).toEqual([[], t(3), 2, true]);
          b.end();
        }
      }
    });

    it("is clicked in its head at once where Gmail's keys are known to be turned off, and no key is pressed for it", () => {
      for (const op of [STAR, UNSTAR]) {
        const b = up(op, { keys: false });
        b.engine.keysOff = () => true;
        b.ask(7, op, 3);
        b.sched.advance(1);
        expect([b.more(), b.presses, b.did()]).toEqual([['told 7', 'acked 7'], ['click message 1'], made(op)]);
        b.end();
      }
    });

    it('that Gmail does not take there is given up within a second, and asked for again it is made in the row, once Gmail was sent back to its list for it', () => {
      for (const op of [STAR, UNSTAR]) {
        const b = up(op, { quirks: { dropped: 1 } });
        b.ask(7, op, 3);
        b.sched.advance(HEAD_MS - 1);
        expect([b.more(), b.presses]).toEqual([[], ['s', 'click message 1']]);
        b.sched.advance(LOOK_MS + 2);
        expect([b.more(), b.gmail.opened, b.did()]).toEqual([['refused 7 there'], t(3), '']);
        b.gmail.quirks = { ...b.gmail.quirks, dropped: 0 };
        b.ask(7, op, 3);
        b.hears('acked 7');
        expect([b.answers(), b.gmail.opened, b.presses.slice(2), b.did(), b.gmail.outOfSight]).toEqual([['opened none', 'told 7', 'acked 7'], null, [op.on ? 'click 3' : 's'], made(op), []]);
        b.end();
      }
    });

    it('with several messages: whichever of them changes is the proof, and none of them keeps one that is to come off', () => {
      for (const [op, messages, current, presses] of [
        [STAR, [false, false, false], -1, ['s']],
        [STAR, [false, false, false], 0, ['s']],
        [UNSTAR, [false, false, true], -1, ['s']],
        // The key is about a message that has none: it gets one, and loses it again.
        [UNSTAR, [true, false, false], -1, ['s', 's', 'click message 1']],
        [UNSTAR, [true, false, true], -1, ['s', 'click message 1']],
        [UNSTAR, [true, true, false], -1, ['s', 's', 'click message 1', 'click message 2']],
      ] as const) {
        const b = up(op, { messages: [...messages] });
        b.gmail.current = current;
        b.ask(7, op, 3);
        b.sched.advance(1);
        const at = `${op.on} ${messages}, the key about ${current}`;
        expect([b.more(), b.presses], at).toEqual([['told 7', 'acked 7'], presses]);
        expect([b.gmail.box.get(t(3))!.starred, b.gmail.messages.get(t(3))!.filter(Boolean).length], at).toEqual([op.on, op.on ? 1 : 0]);
        b.end();
      }
    });

    it('of a make that is not known there: the row out of sight says that the key did it, and where the key does nothing the row is next', () => {
      const b = up(STAR, { strange: true });
      b.ask(7, STAR, 3);
      b.sched.advance(140);
      expect([b.more(), b.presses]).toEqual([[], ['s']]);
      b.sched.advance(LOOK_MS);
      expect([b.more(), b.presses, b.did()]).toEqual([['told 7', 'acked 7'], ['s'], '7 star 3']);
      b.end();
      const deaf = up(STAR, { strange: true, keys: false });
      deaf.ask(7, STAR, 3);
      deaf.sched.advance(KEY_MS + LOOK_MS + 1);
      expect([deaf.more(), deaf.presses, deaf.did()]).toEqual([['refused 7 there'], ['s'], '']);
      deaf.end();
      // Whether there is a star to take off does not show: the key could put one more on.
      const off = up(UNSTAR, { strange: true });
      off.ask(7, UNSTAR, 3);
      off.sched.advance(1);
      expect([off.more(), off.presses]).toEqual([['refused 7 there'], []]);
      off.end();
    });

    it('put on in its row a moment before, and to come off: the row, which Gmail blinks out of sight just then, is no proof that it did', () => {
      const b = ready(box(4), { keys: true });
      b.ask(6, STAR, 3);
      b.hears('acked 6');
      b.engine.open(t(3));
      while (b.engine.showing() !== t(3)) b.sched.advance(1);
      while (b.sched.now < b.pressedAt + 1900) b.sched.advance(1);
      b.more();
      // Neither Gmail's key nor a click does anything, and 0.2 s later its row has no star for 0.28 s.
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 1 };
      b.ask(7, UNSTAR, 3);
      let blinked = false;
      const said: string[] = [];
      for (let ms = 0; ms < HEAD_MS + LOOK_MS + 2; ms++) {
        b.sched.advance(1);
        blinked ||= b.gmail.homeRow(t(3))!.querySelector('.T-KT')!.classList.contains('aXw');
        said.push(...b.answers());
      }
      expect([blinked, said, b.starred()]).toEqual([true, ['refused 7 there'], '3']);
      b.end();
    });

    it("that is there already is not put on once more; one that is to come off, and was pressed a moment ago, is clicked till it is off where Gmail's keys are turned off", () => {
      const b = up(STAR);
      // The user put it on in Gmail's reader.
      pressKey(b.gmail.doc, 's');
      b.presses.length = 0;
      b.ask(7, STAR, 3);
      // (Not at once: it may be Gmail drawing it for a moment as it was.)
      b.sched.advance(HOLDS_MS - 1);
      expect(b.more()).toEqual([]);
      b.sched.advance(LOOK_MS + 1);
      expect([b.more(), b.presses, b.starred()]).toEqual([['told 7', 'acked 7'], [], '3']);
      b.end();
      const kinds = up(STAR, { keys: false, kinds: 3 });
      kinds.ask(6, STAR, 3);
      kinds.hears('acked 6');
      kinds.presses.length = 0;
      kinds.sched.advance(500);
      kinds.ask(7, UNSTAR, 3);
      kinds.sched.advance(KEY_MS + LOOK_MS + 1);
      expect([kinds.answers().filter((x) => x.endsWith('7')), kinds.presses, kinds.starred()]).toEqual([['told 7', 'acked 7'], ['s', ...Array.from({ length: 3 }, () => 'click message 1')], '']);
      kinds.end();
    });

    it('says nothing of the rest of its row, which is behind in that when the list is back: mail that was unread and is read now does not show unread once more', () => {
      for (const op of [STAR, UNSTAR]) {
        for (let seed = 1; seed <= 8; seed++) {
          const w = full(box(4).map((f) => ({ ...f, starred: !op.on })), { seed });
          w.gmail.keys = true;
          w.core.open(t(3));
          w.sched.drain();
          expect([w.gmail.box.get(t(3))!.unread, w.core.facts(t(3))!.unread]).toEqual([false, false]);
          w.core.act(op);
          w.sched.advance(300);
          // Gmail has the star on the row by now, and shows it as unread for a moment more.
          expect(w.gmail.homeRow(t(3))!.className).toContain('zE');
          const seen = new Set<string>();
          w.core.watch(() => seen.add(`${w.core.facts(t(3))!.unread} ${w.core.facts(t(3))!.starred}`));
          w.core.close();
          w.sched.drain();
          expect([...seen], `${op.on}, seed ${seed}`).toEqual([`false ${op.on}`]);
          expect(w.gmail.homeRow(t(3))!.className).toContain('yO');
          w.dispose();
        }
      }
    });

    it('with the core in it: s and then the next email, that one opens at once, without a read of the inbox, and Gmail has the star', () => {
      for (const keys of [true, false]) {
        for (let seed = 1; seed <= 6; seed++) {
          const w = full(box(4), { seed });
          w.gmail.keys = keys;
          w.core.open(t(3));
          w.sched.drain();
          const from = w.calls.length;
          const at = w.sched.now;
          const c = w.core.act(STAR)!;
          w.core.move(1);
          while (w.calls.length < from + 2) w.sched.advance(1);
          expect(w.sched.now - at, `keys ${keys}, seed ${seed}`).toBeLessThan(keys ? 5 : KEY_MS + LOOK_MS + 5);
          w.sched.drain();
          expect(w.calls.slice(from).map((x) => x.type), `keys ${keys}, seed ${seed}`).toEqual(['act', 'open']);
          expect([c.state, c.tries, w.gmail.box.get(t(3))!.starred, w.gmail.opened]).toEqual(['done', 1, true, t(2)]);
          w.dispose();
        }
      }
    });
  });

  it('of another email than the one that is up there is made in the list, once that is back', () => {
    const b = ready(box(4));
    b.engine.open(t(3));
    b.sched.drain();
    b.more();
    b.ask(7, STAR, 2);
    b.hears('acked 7');
    expect([b.did(), b.presses, b.gmail.opened, b.gmail.outOfSight]).toEqual(['7 star 2', ['click 2'], null, []]);
    b.end();
  });

  it("comes off by Gmail's own key, on the row its cursor was brought to, where its keys are turned on: whatever kind it is, and however many kinds there are", () => {
    for (const kinds of [1, 3]) {
      for (const ns of [[3], [5, 3, 2]]) {
        for (let seed = 1; seed <= 10; seed++) {
          const at = `${ns.join(' ')} of ${kinds} kinds, seed ${seed}`;
          // (With several kinds, one of them has another than the yellow one.)
          const mails = box(6).map((f) => ({ ...f, starred: f.id !== t(1), ...(kinds > 1 && f.id === t(3) ? { star: 'blue-star' } : {}) }));
          const b = ready(mails, { seed, kinds, keys: true });
          // (In every other run Gmail goes from kind to kind however long ago the last press was. Of three the yellow one is the first, and the blue one the next.)
          const round = seed % 2 === 0;
          if (round) b.gmail.sKey = 'round';
          b.ask(7, UNSTAR, ...ns);
          b.hears('acked 7', 5_000);
          expect(b.answers(), at).toEqual(['told 7', 'acked 7']);
          expect(b.presses, at).toEqual(ns.flatMap((n) => Array.from({ length: kinds === 1 || !round ? 1 : n === 3 ? 2 : 3 }, () => 's')));
          b.sched.drain();
          expect([b.did(), b.starred(), b.clean()], at).toEqual([ns.map((n) => `7 unstar ${n}`).join(', '), nums([6, 5, 4, 3, 2].filter((n) => !ns.includes(n)).map(t)), true]);
          b.end();
        }
      }
    }
  });

  it("comes off by a click at once where Gmail's keys are known to be turned off: its row is not ticked for the cursor", () => {
    for (const ns of [[3], [5, 3, 2]]) {
      const b = ready(box(6).map((f) => ({ ...f, starred: true })), { keys: false });
      b.engine.keysOff = () => true;
      const from = b.sched.now;
      b.ask(7, UNSTAR, ...ns);
      b.sched.advance(1);
      expect(b.presses).toEqual([`click ${ns[0]}`]);
      b.hears('acked 7');
      expect(b.presses).toEqual(ns.map((n) => `click ${n}`));
      expect(b.sched.now - from).toBeLessThan(ns.length * 100 + 50);
      expect(b.clean()).toBe(true);
      b.end();
    }
  });

  it("comes off by a click where Gmail's keys are turned off: its cursor is waited for once, not for every row", () => {
    for (const ns of [[3], [5, 3, 2]]) {
      for (let seed = 1; seed <= 10; seed++) {
        const at = `${ns.join(' ')}, seed ${seed}`;
        const b = ready(box(6).map((f) => ({ ...f, ...ON })), { seed });
        const from = b.sched.now;
        b.ask(7, UNSTAR, ...ns);
        b.hears('told 7', 5_000);
        // (Up to 0.1s for each to show that it came off.)
        expect(b.sched.now - from, at).toBeLessThan(CURSOR_MS + ns.length * 100 + 50);
        b.sched.drain();
        expect([b.presses, b.did(), b.starred(), b.clean()], at).toEqual([ns.map((n) => `click ${n}`), ns.map((n) => `7 unstar ${n}`).join(', '), nums([6, 5, 4, 3, 2, 1].filter((n) => !ns.includes(n)).map(t)), true]);
        expect(b.answers(), at).toEqual(['told 7', 'acked 7']);
        b.end();
      }
    }
  });

  it("comes off by a click where the cursor does not stay on a row that is no longer ticked: the key is not pressed for a row Gmail's cursor is not on", () => {
    const b = ready(box(6).map((f) => ({ ...f, ...ON })), { keys: true });
    b.gmail.cursorStays = false;
    b.ask(7, UNSTAR, 5, 3);
    b.hears('acked 7', 5_000);
    b.sched.drain();
    expect([b.presses, b.starred(), b.clean()]).toEqual([['click 5', 'click 3'], '6 4 2 1', true]);
    b.end();
  });

  it('comes off in a row that leaves the list before it can say so: the email says so, looked up by its id, and nothing is pressed again', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = ready(box(6).map((f) => ({ ...f, ...ON })), { seed, keys: seed % 2 === 0 });
      b.ask(7, UNSTAR, 3);
      b.until(() => b.did() !== '');
      b.gmail.elsewhere(t(3), { type: 'archive' });
      b.gmail.catchUp();
      b.hears('acked 7', 10_000);
      b.sched.drain();
      expect(b.answers().filter((x) => / 7/.test(x)), `seed ${seed}`).toEqual(['told 7', 'acked 7']);
      expect([b.presses, b.did(), b.starred(), b.clean()], `seed ${seed}`).toEqual([[seed % 2 ? 'click 3' : 's'], '7 unstar 3', '6 5 4 2 1', true]);
      b.end();
    }
  });

  it('and also when the user has gone to an email by then: it could not be told, and told anew the email says so', () => {
    for (const keys of [true, false]) {
      const b = ready(box(6).map((f) => ({ ...f, ...ON })), { keys });
      b.ask(7, UNSTAR, 3);
      b.until(() => b.did() !== '');
      b.gmail.elsewhere(t(3), { type: 'archive' });
      b.gmail.catchUp();
      b.gmail.visit('inbox/' + longId(t(5)));
      b.hears('refused 7', 10_000);
      b.sched.drain();
      b.gmail.back();
      b.sched.drain();
      b.more();
      b.ask(7, UNSTAR, 3);
      b.sched.drain();
      expect([b.answers().filter((x) => / 7/.test(x)), b.presses.length, b.did(), b.starred()], String(keys)).toEqual([['told 7', 'acked 7'], 1, '7 unstar 3', '6 5 4 2 1']);
      b.end();
    }
  });

  it("where Gmail's keys are turned off, one click takes a star of any kind off; one that a click has only brought to its next kind is not clicked on, but taken off by \"Remove star\" in the menu under More, out of sight", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const b = ready(box(6).map((f) => ({ ...f, ...ON, star: 'red-bang' })), { kinds: 3, seed });
      b.ask(7, UNSTAR, 3);
      b.hears('acked 7');
      b.sched.drain();
      expect([b.answers(), b.presses, b.starred(), b.clean()], `seed ${seed}`).toEqual([['told 7', 'acked 7'], ['click 3'], '6 5 4 2 1', true]);
      b.end();
      // Several, of which two were given their star a moment ago.
      const c = ready(box(6).map((f) => (f.id === t(5) ? { ...f, ...ON } : f)), { kinds: 3, seed });
      c.ask(6, STAR, 3, 2);
      c.hears('acked 6');
      c.presses.length = 0;
      const box1 = c.gmail.doc.createElement('input');
      c.gmail.doc.body.append(box1);
      box1.focus();
      const at = c.sched.now;
      c.ask(7, UNSTAR, 5, 3, 2);
      const more = (): HTMLElement | null => c.gmail.doc.querySelector('body > .fake-more');
      let seen = 0;
      c.until(() => {
        // (The mark is there because this document keeps what it worked out about an element until that changes.)
        more()?.setAttribute('data-asked', String(c.sched.now));
        if (more() && more()!.style.display !== 'none' && c.gmail.doc.defaultView!.getComputedStyle(more()!).visibility !== 'hidden') seen++;
        expect(c.gmail.doc.activeElement).toBe(box1);
        return c.said.some((ev) => short(ev) === 'told 7');
      }, 3_000);
      expect(c.sched.now - at, `seed ${seed}`).toBeLessThan(CURSOR_MS + 600);
      expect([c.presses, seen, c.starred()], `seed ${seed}`).toEqual([['click 5', 'click 3'], 0, '']);
      c.hears('acked 7 with Undo');
      expect(c.gmail.doc.documentElement.hasAttribute('data-tidings-unseen')).toBe(false);
      c.sched.drain();
      expect([c.gmail.ticks(), c.gmail.outOfSight, more()!.style.display, c.starred()], `seed ${seed}`).toEqual([[], [], 'none', '']);
      c.end();
    }
  });

  // Random use, seed "14,paged".
  it('an email opened right after "Remove star" was pressed: the row, back on show, may still have the star. It is behind, and the star that is put on again is pressed', () => {
    let behind = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const b = ready(box(6), { kinds: 3, seed });
      b.ask(6, STAR, 3);
      b.hears('acked 6');
      b.gmail.rowsMs = [2_000, 2_000];
      b.ask(7, UNSTAR, 3);
      b.hears('told 7');
      b.engine.open(t(5));
      b.hears('acked 7 with Undo');
      b.sched.advance(8_000);
      b.gmail.rowsMs = [50, 60];
      b.gmail.back();
      b.until(() => !!b.gmail.rowEl(t(3)));
      if (b.gmail.rowEl(t(3))!.querySelector('.T-KT:not(.aXw)')) behind++;
      b.ask(8, STAR, 3);
      b.sched.drain();
      expect([b.answers().filter((x) => /(told|refused) 8/.test(x)), b.starred(), b.clean()], `seed ${seed}`).toEqual([['told 8'], '3', true]);
      b.end();
    }
    expect(behind).toBeGreaterThan(0);
  });

  it('and where that entry is not to be had the clicks go on till it is off', () => {
    const b = ready(box(6), { kinds: 3 });
    b.ask(6, STAR, 3);
    b.hears('acked 6');
    b.presses.length = 0;
    // (A menu that says it in a way we do not know.)
    const strip = (): void => b.gmail.doc.querySelectorAll('body > .fake-more .H9wCl').forEach((it) => it.remove());
    b.sched.ends.add(strip);
    b.ask(7, UNSTAR, 3);
    b.hears('acked 7', 5_000);
    b.sched.drain();
    expect([b.presses, b.starred(), b.gmail.ticks()]).toEqual([['click 3', 'click 3', 'click 3'], '', []]);
    expect([b.gmail.doc.documentElement.hasAttribute('data-tidings-unseen'), b.gmail.doc.querySelector<HTMLElement>('body > .fake-more')!.style.display]).toEqual([false, 'none']);
    b.end();
  });

  it("that Gmail does not take off is not said to be off: its key was pressed once, the star clicked once, and each had its time", () => {
    const b = ready(box(6).map((f) => ({ ...f, ...ON })), { keys: true, quirks: { dropped: 1 } });
    b.ask(7, UNSTAR, 3);
    b.sched.advance(OFF_MS);
    expect([b.more(), b.presses]).toEqual([[], ['s']]);
    b.sched.advance(200);
    expect([b.more(), b.presses]).toEqual([[], ['s', 'click 3']]);
    b.sched.advance(OFF_MS);
    expect([b.more(), b.presses]).toEqual([['refused 7'], ['s', 'click 3']]);
    b.sched.drain();
    expect([b.starred(), b.clean()]).toEqual(['6 5 4 3 2 1', true]);
    b.end();
  });

  it('has its row counted as drawn anew once more when Gmail calls it by its new name: that comes late, and our copy of the row is to have it too', () => {
    const b = ready(box(3), { seed: 4 });
    const rev = b.engine.rev(t(3));
    b.ask(7, STAR, 3);
    b.hears('acked 7');
    const on = b.engine.rev(t(3));
    expect(on).not.toBe(rev);
    expect(b.engine.row(t(3))!.querySelector('td.apU span')!.getAttribute('aria-label')).toBe('Not starred');
    b.sched.advance(2_200);
    expect(b.engine.row(t(3))!.querySelector('td.apU span')!.getAttribute('aria-label')).toBe('Starred');
    expect(b.engine.rev(t(3))).not.toBe(on);
    b.end();
  });

  it('with the core in it: shows at once, holds back nothing, and one that Gmail did not take is made on the second try or given up', () => {
    for (const helped of [true, false]) {
      const w = full(box(3), { quirks: { dropped: 1 } });
      const c = w.core.act(STAR)!;
      expect(w.core.facts(t(3))!.starred).toBe(true);
      w.sched.advance(HEARD_MS + 10);
      expect(c.state).toBe('checking');
      expect(w.core.facts(t(3))!.starred).toBe(true);
      if (helped) w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
      w.sched.drain();
      expect([c.state, c.tries, w.gmail.box.get(t(3))!.starred, w.core.facts(t(3))!.starred]).toEqual(helped ? ['done', 2, true, true] : ['failed', 2, false, false]);
      expect(w.core.failures().map((f) => f.id)).toEqual(helped ? [] : [c.id]);
      w.dispose();
    }
  });

  it('with the core in it: z puts on again the stars that were taken off, and takes off the ones that were put on, by the same presses', () => {
    for (const on of [true, false]) {
      const w = full(box(4).map((f) => ({ ...f, starred: !on })));
      w.gmail.keys = true;
      for (const n of [4, 2]) w.core.pick(t(n));
      const stars = (): string => nums(w.gmail.order.filter((id) => w.gmail.box.get(id)!.starred));
      w.core.act({ type: 'star', on });
      w.sched.drain();
      expect(stars()).toBe(on ? '4 2' : '3 1');
      const back = w.core.undo()!;
      w.sched.drain();
      expect([back.state, back.tries, stars()]).toEqual(['done', 1, on ? '' : '4 3 2 1']);
      expect(w.core.failures()).toEqual([]);
      w.dispose();
    }
  });
});

describe('a change to several conversations at once', () => {
  const ARCHIVE = { type: 'archive' } as const;
  const READ = { type: 'read', on: true } as const;
  const UNREAD = { type: 'read', on: false } as const;
  const act = (b: ReturnType<typeof bare>, cmd: number, op: Parameters<GmailPort['act']>[1], ...ns: number[]): void => {
    b.gmail.cmd = cmd;
    b.engine.act(cmd, op, ns.map(t), 9);
  };
  /** Read and at rest, with nothing said yet. */
  const ready = (mails: readonly Facts[], o: Options = {}): ReturnType<typeof bare> => {
    const b = bare(mails, o);
    b.readAll();
    b.more();
    return b;
  };
  const inInbox = (b: ReturnType<typeof bare>): string => nums(b.gmail.order.filter((id) => b.gmail.box.get(id)!.inbox));
  const unread = (b: ReturnType<typeof bare>): string => nums(b.gmail.order.filter((id) => b.gmail.box.get(id)!.unread));
  const rowsOf = (b: ReturnType<typeof bare>): string => nums([...b.gmail.doc.querySelectorAll('div[role="main"] tr.zA [data-thread-id]')].map((e) => e.getAttribute('data-thread-id')!.slice(1)));
  /** The user ticks a row of Gmail's own list. */
  const tick = (b: ReturnType<typeof bare>, n: number): void => {
    const el = b.gmail.rowEl(t(n))!.querySelector('.oZ-jc')!;
    el.dispatchEvent(new (el.ownerDocument.defaultView!.MouseEvent)('click', { bubbles: true }));
  };

  it('is made with one press for all of them: told once, gone together, with one notice and one Undo', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed });
      act(b, 7, ARCHIVE, 5, 3, 2);
      b.sched.advance(1);
      expect(b.more(), at).toEqual(['told 7']);
      expect(b.gmail.did, at).toEqual([{ cmd: 7, op: ARCHIVE, ids: [t(5), t(3), t(2)] }]);
      b.sched.advance(HEARD_MS + 10);
      const said = b.more();
      expect(said, at).toContain('gone: 5 3 2');
      expect(said.filter((x) => x === 'acked 7 with Undo'), at).toHaveLength(1);
      expect(said, at).not.toContain('silent 7');
      expect(b.gmail.doc.querySelector('.b8.UC.bAp .bAq')?.textContent, at).toBe('3 conversations archived.');
      expect(inInbox(b), at).toBe('6 4 1');
      expect(b.gmail.ticks(), at).toEqual([]);
      expect(b.gmail.address, at).toBe('inbox');
      b.end();
    }
  });

  it("is taken back whole with the one Undo: every row is back in its place, and none of them stays ticked as Gmail's Undo brings them back", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed });
      act(b, 7, ARCHIVE, 5, 3, 2);
      b.hears('acked 7 with Undo');
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(HEARD_MS + 10);
      expect(b.gmail.did.map((d) => `${d.cmd} ${d.op.type} ${nums(d.ids)}`), at).toEqual(['7 archive 5 3 2', '8 inbox 5 3 2']);
      expect(b.more(), at).toContain('acked 8');
      expect(rowsOf(b), at).toBe('6 5 4 3 2 1');
      expect(b.gmail.ticks(), at).toEqual([]);
      b.end();
    }
  });

  it("whose Undo the user presses in Gmail's own notice: the rows come back, ticked one time and not another, and are not left ticked", () => {
    const came = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed });
      act(b, 7, ARCHIVE, 5, 3);
      b.hears('acked 7 with Undo');
      b.sched.advance(1000);
      const link = b.gmail.doc.getElementById('link_undo')!;
      link.dispatchEvent(new (link.ownerDocument.defaultView!.MouseEvent)('click', { bubbles: true }));
      // (Looked at before the engine is: at every step of the clock.)
      let ticked = '';
      b.gmail.doc.addEventListener('click', () => (ticked ||= nums(b.gmail.ticks())), true);
      b.sched.advance(2000);
      came.add(ticked);
      expect(rowsOf(b), at).toBe('6 5 4 3 2 1');
      expect(b.gmail.ticks(), at).toEqual([]);
      b.end();
    }
    expect([...came].sort()).toEqual(['', '5 3']);
  });

  it("presses only a button that is on show: the one that marks ticked rows unread takes the place of the one that marks them read a moment after the ticks", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const at = `seed ${seed}`;
      // Two read, two unread.
      const b = ready([m(4), m(3), m(2, { unread: false }), m(1, { unread: false })], { seed });
      // An unread row was ticked and unticked before: "Mark as read" is the one the toolbar has.
      tick(b, 4);
      b.sched.advance(200);
      tick(b, 4);
      b.sched.advance(200);
      const began = b.sched.now;
      act(b, 7, UNREAD, 2, 1);
      b.sched.advance(40);
      expect([nums(b.gmail.ticks()), b.gmail.did.length], at).toEqual(['2 1', 0]);
      b.hears('told 7');
      expect(b.sched.now - began, at).toBeLessThan(LOOK_MS);
      expect(b.gmail.did.map((d) => [d.op, nums(d.ids)]), at).toEqual([[UNREAD, '2 1']]);
      b.sched.advance(HEARD_MS * 2);
      expect([unread(b), b.gmail.ticks()], at).toEqual(['4 3 2 1', []]);
      // And the other way round.
      act(b, 8, READ, 4, 3);
      b.sched.advance(40);
      expect(b.gmail.did.length, at).toBe(1);
      b.sched.advance(HEARD_MS * 2);
      expect([unread(b), b.gmail.ticks()], at).toEqual(['2 1', []]);
      expect(b.gmail.outOfSight, at).toEqual([]);
      b.end();
    }
  });

  it('is given up when the button for it does not come on show in time: a hidden one is never pressed', () => {
    const b = ready(box(4));
    const button = b.gmail.doc.querySelector<HTMLElement>('div[role="main"] [act="1"]')!;
    // Whatever Gmail does about it, the button stays hidden, in a group that is on show.
    Object.defineProperty(button, 'style', { get: () => ({ display: 'none' }) });
    act(b, 7, READ, 4, 2);
    b.sched.advance(TICK_MS - 50);
    expect([b.more(), nums(b.gmail.ticks())]).toEqual([[], '4 2']);
    b.sched.advance(200);
    expect(b.more()).toEqual(['refused 7']);
    expect([b.gmail.did, b.gmail.ticks(), b.gmail.outOfSight]).toEqual([[], [], []]);
    b.end();
  });

  it("with the list left right after the press, for 0.3s: the notice and its Undo are there, also where the rows still stand in Gmail's list then; they tell nothing, and no tick stays", () => {
    let stood = 0;
    for (const staysPut of [0, 1]) {
      for (let seed = 1; seed <= 24; seed++) {
        const at = `staysPut ${staysPut}, seed ${seed}`;
        const b = ready(box(6), { seed, quirks: { staysPut } });
        act(b, 7, ARCHIVE, 5, 3);
        b.hears('told 7');
        b.gmail.visit('sent');
        b.until(() => b.gmail.onShow === 'other');
        // (The rows may have gone before the other list came.)
        const stands = !!staysPut && b.gmail.doc.querySelectorAll('div.bGI:not([role="main"]) tr.zA').length === 6;
        if (stands) stood++;
        b.sched.advance(300);
        b.gmail.visit('inbox');
        b.sched.advance(HEARD_MS);
        const said = b.more();
        expect(said.filter((x) => /^(acked|silent|refused)/.test(x)), at).toContain('acked 7 with Undo');
        expect(said.filter((x) => x.startsWith('silent') || (x.startsWith('news') && /\b[53]\b/.test(x))), at).toEqual([]);
        expect([rowsOf(b), b.gmail.ticks()], at).toEqual([stands ? '6 5 4 3 2 1' : '6 4 2 1', []]);
        expect(undoLink(b.gmail), at).not.toBeNull();
        b.gmail.cmd = 8;
        b.engine.undo(8, 7);
        b.sched.advance(HEARD_MS + 10);
        expect(b.more(), at).toContain('acked 8');
        expect([inInbox(b), rowsOf(b), b.gmail.ticks()], at).toEqual(['6 5 4 3 2 1', '6 5 4 3 2 1', []]);
        expect(b.gmail.outOfSight, at).toEqual([]);
        b.end();
      }
    }
    expect(stood).toBeGreaterThan(3);
  });

  it("never touches a row or the toolbar of a list that is not on show: with an email up in Gmail's reader, with another list up, and on the way between them", () => {
    for (const up of ['email', 'sent']) {
      for (const op of [ARCHIVE, READ]) {
        for (const ns of [[4], [4, 2]]) {
          for (const ms of [0, 50, 200, 2000]) {
            const at = `${up}, ${op.type} ${ns.join(' ')}, ${ms}ms`;
            const b = ready(box(4));
            // Every press on something of a list, and whether that list is the view on show.
            const seen: boolean[] = [];
            for (const type of ['click', 'mousedown']) b.gmail.doc.addEventListener(type, (e) => {
              const view = (e.target as Element).closest('div.bGI');
              if (view) seen.push(view.getAttribute('role') === 'main');
            }, true);
            if (up === 'email') {
              b.engine.open(t(3));
              b.hears('answer opened 3');
            } else b.gmail.visit('sent');
            b.sched.advance(ms);
            act(b, 7, op, ...ns);
            b.sched.advance(1000);
            if (up === 'sent') {
              expect(b.gmail.did, at).toEqual([]);
              b.gmail.visit('inbox');
            }
            b.sched.advance(HEARD_MS * 2);
            expect(b.gmail.did.map((d) => nums(d.ids)), at).toEqual([ns.join(' ')]);
            expect([seen.length > 0, seen.includes(false), b.gmail.outOfSight, b.gmail.ticks()], at).toEqual([true, false, [], []]);
            b.end();
          }
        }
      }
    }
  });

  it('marks them read, or unread, in place, and takes the ticks off that Gmail leaves on: not before Gmail has shown the change', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(4), { seed });
      act(b, 7, READ, 4, 2);
      b.hears('told 7');
      expect(nums(b.gmail.ticks()), at).toBe('4 2');
      b.until(() => b.said.some((ev) => ev.type === 'acked' && ev.cmd === 7));
      b.sched.advance(LOOK_MS);
      expect(unread(b), at).toBe('3 1');
      expect(b.gmail.ticks(), at).toEqual([]);
      b.sched.advance(HEARD_MS);
      expect(b.more().filter((x) => x === 'news: 4 2' || x === 'silent 7'), at).toEqual(['news: 4 2']);
      act(b, 8, UNREAD, 4, 2);
      b.sched.advance(HEARD_MS);
      expect(unread(b), at).toBe('4 3 2 1');
      expect(b.gmail.ticks(), at).toEqual([]);
      expect(b.gmail.did.map((d) => `${d.cmd} ${nums(d.ids)}`), at).toEqual(['7 4 2', '8 4 2']);
      b.end();
    }
  });

  it('counts as made only when Gmail has shown it of every one of them: one row that changed elsewhere says nothing of the others', () => {
    const b = ready(box(4), { quirks: { dropped: 1 } });
    act(b, 7, READ, 4, 2);
    b.sched.advance(50);
    b.gmail.elsewhere(t(4), READ);
    b.gmail.catchUp();
    b.sched.advance(HEARD_MS);
    const said = b.more();
    expect(said).toContain('news: 4');
    expect(said).toContain('silent 7');
    expect(said).not.toContain('acked 7');
    b.end();
  });

  it('is refused when one of them is not on the page Gmail has on show, and nothing is ticked', () => {
    const b = ready(box(8), { page: 3 });
    let ticked = 0;
    b.gmail.doc.addEventListener('click', () => ticked++, true);
    act(b, 7, ARCHIVE, 8, 7, 2);
    b.sched.advance(HEARD_MS);
    expect(b.more()).toEqual(['refused 7']);
    expect([ticked, b.gmail.did, b.gmail.ticks()]).toEqual([0, [], []]);
    b.end();
  });

  it('is refused when one of the rows says so already, and nothing is ticked', () => {
    const b = ready([m(3), m(2, { unread: false }), m(1)]);
    act(b, 7, READ, 3, 2);
    b.sched.advance(HEARD_MS);
    expect(b.more()).toEqual(['refused 7']);
    expect([unread(b), b.gmail.did, b.gmail.ticks()]).toEqual(['3 1', [], []]);
    b.end();
  });

  it('is made to exactly them: a row that was ticked before is unticked first', () => {
    const b = ready(box(5));
    tick(b, 4);
    tick(b, 2);
    act(b, 7, ARCHIVE, 5, 2);
    b.sched.advance(HEARD_MS);
    expect(b.gmail.did.map((d) => nums(d.ids))).toEqual(['5 2']);
    expect(inInbox(b)).toBe('4 3 1');
    expect(b.gmail.ticks()).toEqual([]);
    b.end();
  });

  it('is made to exactly them, also when a ticked row was drawn anew just before, for an email read a moment ago', () => {
    const b = ready(box(5));
    b.engine.open(t(4));
    b.until(() => !b.gmail.box.get(t(4))!.unread);
    b.engine.close();
    b.hears('answer opened none');
    tick(b, 4);
    // Back on the list Gmail draws the row as read a little later. It is still ticked, and shows it.
    b.until(() => !b.gmail.rowEl(t(4))!.classList.contains('zE'));
    expect(b.gmail.rowEl(t(4))!.classList.contains('x7')).toBe(true);
    act(b, 7, ARCHIVE, 5, 2);
    b.sched.advance(HEARD_MS);
    expect(b.gmail.did.map((d) => nums(d.ids))).toEqual(['5 2']);
    expect(inInbox(b)).toBe('4 3 1');
    expect(b.gmail.ticks()).toEqual([]);
    b.end();
  });

  it('is pressed for only once the ticks are right and the button is there, however often Gmail does not take a click at first', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed, quirks: { unticked: 0.4, slowBar: 0.5 } });
      if (seed % 2) tick(b, 4);
      act(b, 7, ARCHIVE, 5, 3, 2);
      b.sched.advance(TICK_MS + HEARD_MS);
      expect(b.gmail.did.map((d) => nums(d.ids)), at).toEqual(['5 3 2']);
      expect(b.gmail.ticks(), at).toEqual([]);
      b.end();
    }
  });

  it('is given up when the ticks cannot be made right in time, and those that were made are taken off', () => {
    const b = ready(box(4));
    // Gmail does not take the clicks on one of the boxes.
    b.gmail.rowEl(t(2))!.addEventListener('click', (e) => e.stopPropagation());
    act(b, 7, ARCHIVE, 4, 2);
    b.sched.advance(TICK_MS - 50);
    expect(b.more()).toEqual([]);
    expect(nums(b.gmail.ticks())).toBe('4');
    b.sched.advance(200);
    expect(b.more()).toEqual(['refused 7']);
    expect([b.gmail.did, b.gmail.ticks()]).toEqual([[], []]);
    b.end();
  });

  it('is given up when a row that was ticked before cannot be unticked: it would be changed along', () => {
    const b = ready(box(4));
    tick(b, 3);
    b.gmail.rowEl(t(3))!.addEventListener('click', (e) => e.stopPropagation());
    act(b, 7, ARCHIVE, 4, 2);
    b.sched.advance(TICK_MS + 200);
    expect(b.more()).toEqual(['refused 7']);
    expect([nums(b.gmail.ticks()), b.gmail.did]).toEqual(['3', []]);
    b.end();
  });

  it('to rows Gmail still changes before it takes them out (one was read a moment ago, and turns read in the list): those rows tell nothing', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const b = ready(box(4), { seed });
      b.engine.open(t(2));
      b.sched.drain();
      b.engine.close();
      b.hears('answer opened none');
      b.more();
      act(b, 7, ARCHIVE, 3, 2);
      b.sched.drain();
      const said = b.more();
      expect(said.slice(said.indexOf('told 7')).filter((x) => x.startsWith('news')), `seed ${seed}`).toEqual([]);
      expect(said, `seed ${seed}`).toContain('gone: 3 2');
      b.end();
    }
  });

  it('is refused when one of the rows leaves the list while the others are being ticked, and no tick is left', () => {
    const b = ready(box(4));
    b.gmail.rowEl(t(2))!.addEventListener('click', (e) => e.stopPropagation());
    act(b, 7, ARCHIVE, 4, 2);
    b.sched.advance(150);
    expect(nums(b.gmail.ticks())).toBe('4');
    b.gmail.elsewhere(t(2), ARCHIVE);
    b.gmail.catchUp();
    b.sched.advance(1000);
    expect(b.more()).toContain('refused 7');
    expect([b.gmail.did, b.gmail.ticks()]).toEqual([[], []]);
    b.end();
  });

  it('whose press Gmail does not take is told as unanswered, with no tick left: the inbox can be read again', () => {
    const b = ready(box(4), { quirks: { dropped: 1 } });
    act(b, 7, ARCHIVE, 4, 2);
    b.sched.advance(HEARD_MS + LOOK_MS);
    expect(b.more()).toEqual(['told 7', 'slow 7', 'silent 7']);
    expect(inInbox(b)).toBe('4 3 2 1');
    expect(b.gmail.ticks()).toEqual([]);
    b.readAll();
    expect(b.more()).toEqual(['answer whole: 4 3 2 1']);
    expect(b.engine.broken).toBe(false);
    b.end();
  });

  it('for which no notice comes is made all the same, as the rows show, and there is no Undo for it', () => {
    for (const op of [ARCHIVE, READ]) {
      const b = ready(box(4), { quirks: { noNotice: 1 } });
      act(b, 7, op, 4, 2);
      b.sched.advance(HEARD_MS + 10);
      const said = b.more();
      expect(said, op.type).toContain('acked 7');
      expect(said, op.type).not.toContain('silent 7');
      expect(b.gmail.ticks(), op.type).toEqual([]);
      b.gmail.cmd = 8;
      b.engine.undo(8, 7);
      b.sched.advance(10);
      expect(b.more(), op.type).toEqual(['refused 8']);
      b.end();
    }
  });

  it('followed at once by a read of the inbox: the read waits for the ticks to go, as Gmail has no Refresh while there are any', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const b = ready(box(4), { seed });
      act(b, 7, READ, 4, 2);
      b.hears('told 7');
      b.read();
      b.sched.drain();
      expect(b.more().filter((x) => x.startsWith('answer')), `seed ${seed}`).toEqual(['answer whole: 4 3 2 1']);
      expect(b.engine.broken, `seed ${seed}`).toBe(false);
      expect(b.gmail.presses, `seed ${seed}`).toBe(2);
      b.end();
    }
  });

  it('leaves no tick behind when the user goes somewhere else in Gmail right after it, or an email is asked for', () => {
    let early = 0;
    for (const go of ['sent', 'email']) {
      for (const ms of [0, 50, 150, 400]) {
        for (let seed = 1; seed <= (ms < 100 ? 20 : 4); seed++) {
          const at = `${go} after ${ms}ms, seed ${seed}`;
          const b = ready(box(4), { seed });
          act(b, 7, READ, 4, 2);
          b.hears('told 7');
          b.sched.advance(ms);
          if (go === 'sent') b.gmail.visit('sent');
          else b.engine.open(t(3));
          b.until(() => b.gmail.onShow !== 'home');
          // (Gmail had shown nothing of the change yet when its list went.)
          if (!b.said.some((ev) => ev.type === 'acked')) early++;
          expect(b.gmail.ticks(), at).toEqual([]);
          b.sched.advance(HEARD_MS);
          expect(b.gmail.ticks(), at).toEqual([]);
          expect(nums(b.gmail.did[0]!.ids), at).toBe('4 2');
          b.end();
        }
      }
    }
    expect(early).toBeGreaterThan(3);
  });

  it('is begun anew when the user leaves while the rows are being ticked, and comes back: no tick stands meanwhile', () => {
    const b = ready(box(4), { quirks: { slowBar: 1 } });
    act(b, 7, ARCHIVE, 4, 2);
    b.sched.advance(2);
    expect(nums(b.gmail.ticks())).toBe('4 2');
    b.gmail.visit('sent');
    b.sched.advance(START_MS);
    expect([b.more().join(' / '), b.gmail.ticks(), b.gmail.did.length]).toEqual(['', [], 0]);
    b.gmail.visit('inbox');
    b.hears('told 7');
    b.sched.advance(HEARD_MS);
    expect(inInbox(b)).toBe('3 1');
    b.end();
  });

  it('leaves no tick behind when the engine is stopped right after it', () => {
    const b = ready(box(4));
    act(b, 7, READ, 4, 2);
    b.hears('told 7');
    expect(nums(b.gmail.ticks())).toBe('4 2');
    b.engine.stop();
    expect(b.gmail.ticks()).toEqual([]);
    b.end();
  });

  it('with our notice up for a change before it: the engine, when it is stopped, takes both the ticks and the notice away', () => {
    const b = ready(box(4));
    act(b, 7, READ, 4, 2);
    b.hears('told 7');
    b.engine.showNotice("Couldn't mark as read.");
    expect([nums(b.gmail.ticks()), !!b.gmail.doc.querySelector(`[${OUR_NOTICE}]`)]).toEqual(['4 2', true]);
    b.engine.stop();
    expect([b.gmail.ticks(), b.gmail.doc.querySelector(`[${OUR_NOTICE}]`)]).toEqual([[], null]);
    b.end();
  });

  it("while an email nobody reads any more is up in Gmail's reader: Gmail is sent to its list first", () => {
    const b = ready(box(4));
    b.engine.open(t(4));
    b.hears('answer opened 4');
    b.sched.advance(2000);
    b.more();
    act(b, 7, ARCHIVE, 4, 2);
    b.hears('told 7');
    b.sched.advance(HEARD_MS);
    expect(b.more().slice(0, 2)).toEqual(['opened none', 'told 7']);
    expect(b.gmail.did.map((d) => nums(d.ids))).toEqual(['4 2']);
    expect(inInbox(b)).toBe('3 1');
    b.end();
  });

  it('does not go on clicking for ever where Gmail does not take a tick off again', () => {
    const b = ready(box(4));
    act(b, 7, READ, 4, 2);
    b.hears('told 7');
    b.gmail.quirks = { ...b.gmail.quirks, unticked: 1 };
    b.sched.advance(60_000);
    expect(nums(b.gmail.ticks())).toBe('4 2');
    expect(b.sched.pending()).toBe(0);
    // The next thing that happens in the list has it tried again.
    b.gmail.quirks = { ...b.gmail.quirks, unticked: 0 };
    b.gmail.arrive(m(5));
    b.gmail.catchUp();
    b.sched.advance(1000);
    expect(b.gmail.ticks()).toEqual([]);
    b.end();
  });

  /** Whenever a tick box or a button of Gmail's list is pressed: what it was, the rows that are ticked at that moment, and whether Gmail's notice is up. */
  const presses = (b: ReturnType<typeof bare>): { what: 'tick' | 'button'; at: number; ticks: string; up: boolean }[] => {
    const all: { what: 'tick' | 'button'; at: number; ticks: string; up: boolean }[] = [];
    b.gmail.doc.addEventListener(
      'click',
      (e) => {
        const el = e.target as Element;
        const what = el.closest('.oZ-jc') ? 'tick' : el.closest('li.bqX') ? 'button' : null;
        if (what) all.push({ what, at: b.sched.now, ticks: nums(b.gmail.ticks()), up: !!undoLink(b.gmail) });
      },
      true,
    );
    return all;
  };
  const all = (b: ReturnType<typeof bare>): string[] => b.gmail.did.map((d) => `${d.cmd} ${d.op.type} ${nums(d.ids)}`);

  it.each([0, 1, 50, 150, 400, 1000, 1700])("waits for its turn, %sms after a change before it: nothing is ticked in Gmail's list until the first one's notice is up, and the Undo that comes then is for all of the several", (gap) => {
    for (let seed = 1; seed <= 8; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed });
      act(b, 7, ARCHIVE, 5);
      b.hears('told 7');
      b.sched.advance(gap);
      const seen = presses(b);
      act(b, 8, ARCHIVE, 4, 2);
      b.hears('told 8');
      expect(seen.map((p) => [p.what, p.up]), at).toEqual([['tick', true], ['tick', true]]);
      expect(b.log(), at).toContain('acked 7 with Undo');
      b.hears('acked 8 with Undo');
      b.gmail.cmd = 9;
      b.engine.undo(9, 8);
      b.sched.advance(HEARD_MS + 10);
      expect(all(b), at).toEqual(['7 archive 5', '8 archive 4 2', '9 inbox 4 2']);
      expect([rowsOf(b), b.gmail.ticks()], at).toEqual(['6 4 3 2 1', []]);
      b.end();
    }
  });

  it("waits for its turn as long as the notice of the change before may still come, where none does: nothing is ticked before that", () => {
    for (const quirks of [{ noNotice: 1 }, { dropped: 1 }]) {
      const at = JSON.stringify(quirks);
      const b = ready(box(6), { quirks });
      act(b, 7, ARCHIVE, 5);
      b.hears('told 7');
      const told = b.sched.now;
      b.gmail.quirks = { ...b.gmail.quirks, dropped: 0 };
      const seen = presses(b);
      act(b, 8, ARCHIVE, 4, 2);
      b.hears('told 8');
      expect(seen.map((p) => p.what), at).toEqual(['tick', 'tick']);
      expect(seen[0]!.at - told, at).toBeGreaterThanOrEqual(HEARD_MS - 5);
      expect(seen[0]!.at - told, at).toBeLessThanOrEqual(HEARD_MS + LOOK_MS);
      expect(nums(b.gmail.did.at(-1)!.ids), at).toBe('4 2');
      b.end();
    }
  });

  it.each([0, 1, 50, 150, 400, 1000, 1700])("has a single one asked for %sms after it wait: its row's button is pressed with none of the ticks standing, and Gmail's Undo is then for the single one", (gap) => {
    for (const op of [ARCHIVE, READ]) {
      for (let seed = 1; seed <= 6; seed++) {
        const at = `${op.type}, seed ${seed}`;
        // (Gmail does not always take a click on a box.)
        const b = ready(box(6), { seed, quirks: { unticked: seed % 2 ? 0 : 0.4 } });
        act(b, 7, op, 5, 2);
        b.hears('told 7');
        b.sched.advance(gap);
        const seen = presses(b);
        act(b, 8, ARCHIVE, 4);
        b.hears('told 8');
        expect(seen.filter((p) => p.what === 'button').map((p) => [p.ticks, p.up]), at).toEqual([['', true]]);
        b.hears('acked 8 with Undo');
        b.gmail.cmd = 9;
        b.engine.undo(9, 8);
        b.sched.advance(HEARD_MS + 10);
        expect(all(b), at).toEqual([`7 ${op.type} 5 2`, '8 archive 4', '9 inbox 4']);
        expect(b.gmail.ticks(), at).toEqual([]);
        b.end();
      }
    }
  });

  it.each([
    ['one', [4]],
    ['several', [4, 1]],
    ['several that were in it', [5, 4]],
  ])("takes its ticks off as soon as Gmail has shown it, also while the next change (to %s) still waits for its turn, and that is no part of the next change", (_, next) => {
    let early = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const at = `seed ${seed}`;
      const b = ready(box(6), { seed });
      act(b, 7, READ, 5, 2);
      b.hears('told 7');
      act(b, 8, ARCHIVE, ...next);
      b.until(() => b.said.some((ev) => ev.type === 'news'));
      const waiting = !undoLink(b.gmail);
      b.sched.advance(LOOK_MS);
      if (waiting && !undoLink(b.gmail)) {
        early++;
        expect(b.gmail.ticks(), at).toEqual([]);
        expect(b.log(), at).not.toContain('told 8');
      }
      b.sched.advance(HEARD_MS * 2);
      expect(all(b), at).toEqual(['7 read 5 2', `8 archive ${nums(next.map(t))}`]);
      expect(b.gmail.ticks(), at).toEqual([]);
      b.end();
    }
    expect(early).toBeGreaterThan(10);
  });

  it('whose ticks Gmail does not take off again: a single change after it is refused, not made to those rows too, and is made once they are off', () => {
    const b = ready(box(6));
    act(b, 7, READ, 5, 2);
    b.hears('told 7');
    b.gmail.quirks = { ...b.gmail.quirks, unticked: 1 };
    act(b, 8, ARCHIVE, 4);
    b.hears('refused 8', HEARD_MS * 2);
    expect(all(b)).toEqual(['7 read 5 2']);
    b.gmail.quirks = { ...b.gmail.quirks, unticked: 0 };
    act(b, 9, ARCHIVE, 4);
    b.hears('told 9');
    expect(all(b)).toEqual(['7 read 5 2', '9 archive 4']);
    b.end();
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
      // (A search takes its time.)
      for (let ms = 0; ms < (away.startsWith('search') ? 2400 : 600); ms++) {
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
    // For a change the reader has a way for: any other waits for the row in the list.
    expect(b.engine.near([t(7)], { type: 'archive' })).toBe(true);
    expect(b.engine.near([t(7)], { type: 'read', on: true })).toBe(false);
    expect(b.engine.near([t(7)], { type: 'star', on: true })).toBe(true);
    // (The reader it is up in has no Move to Inbox: that goes by its id.)
    expect(b.engine.near([t(7)], { type: 'inbox', from: 'archive' })).toBe(false);
    expect(b.engine.near([t(8)])).toBe(false);
    expect(b.engine.near([t(7), t(8)])).toBe(false);
    b.end();
  });

  it('says which conversations are rows of the page Gmail keeps, while its reader is up too: not one it was told to take out', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    const some = [t(8), t(6), t(5)];
    expect(b.engine.kept(some)).toEqual([t(8), t(6)]);
    b.engine.open(t(8));
    b.sched.drain();
    expect(b.engine.near([t(6)])).toBe(false);
    expect(b.engine.kept(some)).toEqual([t(8), t(6)]);
    b.engine.act(1, { type: 'archive' }, [t(8)], 9);
    b.hears('told 1');
    expect(b.engine.kept(some)).toEqual([t(6)]);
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

  it('keeps the row of mail that left the inbox for a while (it may be brought back), and lets go of the ones that left longest ago', () => {
    const b = bare(box(KEPT_LEFT + 6));
    b.readAll();
    const first = b.engine.row(t(1));
    b.gmail.elsewhere(t(1), { type: 'archive' });
    b.readAll();
    expect(b.engine.row(t(1))).toBe(first);
    expect(b.engine.rev(t(1))).toBeGreaterThan(0);
    // As many more leave as are kept: the first one's row is let go, the last ones' are kept.
    for (let n = 2; n <= KEPT_LEFT + 1; n++) b.gmail.elsewhere(t(n), { type: 'archive' });
    b.readAll();
    expect(b.engine.row(t(1))).toBeUndefined();
    expect(b.engine.rev(t(1))).toBe(0);
    expect(b.engine.row(t(2))).toBeDefined();
    expect(b.engine.row(t(KEPT_LEFT + 1))).toBeDefined();
    expect(b.engine.row(t(KEPT_LEFT + 2))).toBe(b.gmail.rowEl(t(KEPT_LEFT + 2)));
    // One that comes back and leaves again is the last to have left.
    b.gmail.elsewhere(t(2), { type: 'inbox', from: 'archive' });
    b.readAll();
    b.gmail.elsewhere(t(2), { type: 'archive' });
    b.gmail.elsewhere(t(KEPT_LEFT + 2), { type: 'archive' });
    b.readAll();
    expect(b.engine.row(t(2))).toBeDefined();
    expect(b.engine.row(t(KEPT_LEFT + 2))).toBeDefined();
    expect([3, KEPT_LEFT + 1].filter((n) => !b.engine.row(t(n)))).toHaveLength(1);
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

  it('answers what it cannot do as not done', () => {
    const b = bare(box(8), { page: 3 });
    b.readAll();
    b.more();
    // Several of which one is on a page Gmail does not have on show, a look at two at once.
    b.engine.act(7, { type: 'archive' }, [t(8), t(2)], 9);
    b.sched.advance(10);
    b.engine.read(`id:${t(2)},${t(1)}`, 10);
    b.sched.advance(10);
    expect(b.more()).toEqual(['refused 7', 'answer: ']);
    expect(b.gmail.did).toEqual([]);
    expect(b.gmail.address).toBe('inbox');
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

  it("keeps Gmail's own row of every conversation it read, on whichever page, also when it has left the inbox since", () => {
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
    const row = b.engine.row(t(4));
    const rev = b.engine.rev(t(4));
    b.gmail.elsewhere(t(4), { type: 'archive' });
    b.readAll();
    // Kept as it last was: brought back, it shows on our screen before Gmail has drawn it again.
    expect(b.engine.row(t(4))).toBe(row);
    expect(b.engine.rev(t(4))).toBe(rev);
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

  it('has Gmail at its inbox when the user asks for our list: also where that is still on show, and Gmail on its way to something else', () => {
    const b = bare(box(3), { quirks: { stalls: 1 } });
    b.readAll();
    b.engine.goHome();
    expect(b.gmail.address).toBe('inbox');
    // Gmail does not get there.
    b.gmail.visit('search/in%3Asent');
    b.sched.advance(5000);
    expect([b.gmail.onShow, b.engine.atHome()]).toEqual(['home', true]);
    b.engine.goHome();
    expect(b.gmail.address).toBe('inbox');
    // Nor is it taken off an email of ours, or from where it is for us.
    b.engine.open(t(2));
    b.sched.drain();
    b.engine.goHome();
    expect(b.gmail.address).toBe(addressOf(t(2)));
    b.engine.close();
    b.sched.drain();
    b.engine.read('search:is:starred', 60);
    b.until(() => b.gmail.address !== 'inbox');
    const there = b.gmail.address;
    b.engine.goHome();
    expect(b.gmail.address).toBe(there);
    b.end();
  });

  it('takes Gmail back from an address it does not get to: what the user did on our list meanwhile is told then', () => {
    const b = bare(box(3), { quirks: { stalls: 1 } });
    b.readAll();
    b.gmail.visit('search/in%3Asent');
    b.sched.advance(1000);
    b.gmail.cmd = 7;
    b.engine.act(7, { type: 'archive' }, [t(2)], 9);
    b.sched.advance(LOST_MS - 1100);
    expect([b.gmail.address, b.gmail.did]).toEqual(['search/in%3Asent', []]);
    b.sched.advance(200);
    expect([b.gmail.address, b.gmail.did.length]).toEqual(['inbox', 1]);
    b.sched.drain();
    // One it does get to is the user's for as long as they like.
    b.gmail.quirks = { ...b.gmail.quirks, stalls: 0 };
    b.gmail.visit('search/in%3Asent');
    b.sched.advance(3 * LOST_MS);
    expect([b.gmail.address, b.gmail.onShow]).toEqual(['search/in%3Asent', 'other']);
    b.end();
  });

  it('never takes the user out of Chat or Meet, also where nothing in the page tells that they are on show', () => {
    for (const app of ['chat/home', 'calls']) {
      const b = bare(box(3));
      b.readAll();
      b.gmail.appAfter = 20 * LOST_MS;
      b.gmail.visit(app);
      b.sched.advance(3 * LOST_MS);
      expect([b.gmail.address, b.gmail.onShow], app).toEqual([app, 'home']);
      b.end();
    }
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
