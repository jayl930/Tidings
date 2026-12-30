/**
 * An inbox that Gmail splits, for the engine alone on a page made for the
 * test: how it is read through the search that has all of it, what such a
 * read proves, and what a look at its first page tells (sweep.ts,
 * glance.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import type { Parts } from '../fakepage/parts';
import { TestPage } from '../fakepage/testPage';
import { pageWorld } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { rowEls } from './dom';
import { ALL_HASH, DOUBT_MS, GmailPort, MAX_RETRIES, MAX_PAGES, RETRY_MS, SEARCH_MS } from './gmailPort';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i)));
const nums = (list: readonly { id: ThreadId }[]): string => list.map((r) => r.id.replace('thread-f:', '')).join(' ');
const short = (ev: PortEvent): string => {
  if (ev.type === 'rows') return `${ev.asked ? 'answer' : 'rows'}${ev.complete ? ' whole' : ''}: ${nums(ev.rows)}`;
  if (ev.type === 'page' || ev.type === 'news') return `${ev.type}: ${nums(ev.rows)}`;
  if (ev.type === 'gone') return `gone: ${nums(ev.ids.map((id) => ({ id })))}`;
  return ev.type;
};

let done: (() => void)[] = [];
afterEach(() => {
  for (const fn of done) fn();
  done = [];
});

interface Options {
  divided?: Parts;
  /** Those that are Social. The rest is in Primary. */
  social?: number[];
  page?: number;
  quirks?: Partial<Quirks>;
}
function scene(mails: readonly Facts[], o: Options = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page);
  gmail.divided = o.divided ?? 'tabs';
  for (const n of o.social ?? []) gmail.category.set(t(n), 'Social');
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const said: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(
    gmail.env,
    (ev) => void said.push(ev),
    () => ++stamp,
  );
  gmail.start();
  engine.start();
  done.push(() => (engine.stop(), gmail.dispose()));
  let from = 0;
  const s = {
    sched,
    gmail,
    engine,
    said,
    /** What was said since this was last asked. (What each row of Gmail's own list says after a Refresh of ours is in `each`.) */
    more: () => said.slice(from, (from = said.length)).filter((ev) => !(ev.type === 'rows' && ev.apart)).map(short),
    /** What was said of the rows of Gmail's own list after each Refresh of ours. */
    each: () => said.flatMap((ev) => (ev.type === 'rows' && ev.apart ? [nums(ev.rows)] : [])),
    /** What was last said of this mail. */
    facts: (id: ThreadId): Facts | undefined => said.flatMap((ev) => (ev.type === 'rows' || ev.type === 'news' ? ev.rows : [])).findLast((f) => f.id === id),
    read: () => engine.read(INBOX, ++stamp),
    until(so: () => boolean): number {
      const at = sched.now;
      while (!so()) {
        if (sched.now - at > 60_000) throw new Error('that never came to be');
        sched.advance(5);
      }
      return sched.now - at;
    },
    /** It has been read, and Gmail's own list was brought up to date. */
    begin() {
      s.read();
      sched.advance(20_000);
      s.more();
      return s;
    },
  };
  return s;
}
/** Another mail leaves the inbox elsewhere. */
const leaves = (s: ReturnType<typeof scene>, n: number): void => s.gmail.elsewhere(t(n), { type: 'archive' });

describe('an inbox that Gmail splits', () => {
  it('is read page by page through the search, each page said as it comes, its first page once more at the end', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 });
    const went: string[] = [];
    // (The browser tells of each address twice.)
    s.gmail.env.onHash(() => void (went.at(-1) !== s.gmail.address && went.push(s.gmail.address)));
    s.read();
    s.sched.advance(20_000);
    expect(s.more()).toEqual(['page: 7 5 4', 'rows: 7 6 5', 'rows: 4 3 2', 'rows: 1', 'rows: 7 6 5', 'answer whole: 7 6 5 4 3 2 1']);
    expect(went).toEqual([ALL_HASH, `${ALL_HASH}/p2`, `${ALL_HASH}/p3`, ALL_HASH, 'inbox']);
    // Gmail's own list is loaded afresh after it: what each of its rows says counts, and nothing of where they stand.
    expect([s.gmail.presses, s.each()]).toEqual([1, ['7 5 4']]);
  });

  // (Gmail draws nothing anew for such an email, and with its keys off nothing else tells.)
  it.each(['tabs', 'important'] as const)('an email that Gmail leaves unread is read there too once its list was loaded afresh, and everything has its place: %s', (divided) => {
    const w = pageWorld(box(6).map((f, i) => ({ ...f, unread: true, important: i % 2 === 1 })), { divided, categories: { [t(5)]: 'Social' }, quirks: { staysUnread: 1 } });
    done.push(() => w.dispose());
    w.runner.refresh();
    w.sched.advance(20_000);
    const order = w.core.rows(INBOX);
    expect(nums(order.map((id) => ({ id })))).toBe('6 5 4 3 2 1');
    // (At no moment, that is: a look at the search would put it right again a second later.)
    w.core.watch(() => expect(w.core.rows(INBOX)).toEqual(order));
    w.core.open(t(4));
    w.sched.drain();
    expect(w.core.facts(t(4))?.unread).toBe(false);
    w.core.close();
    w.sched.drain();
    // (Told to do so at most a minute later, as in an inbox that is one list.)
    w.engine.freshen();
    w.sched.drain();
    expect([w.gmail.box.get(t(4))?.unread, w.core.facts(t(4))?.unread]).toEqual([false, false]);
    expect(w.core.rows(INBOX)).toEqual(order);
  });

  it('with sections says nothing of its own list, which is in no order of the inbox, before the search has shown that', () => {
    const s = scene(box(4).map((f, i) => ({ ...f, important: i % 2 === 1 })), { divided: 'important', page: 3 });
    s.read();
    s.sched.advance(20_000);
    expect(s.more()).toEqual(['rows: 4 3 2', 'rows: 1', 'rows: 4 3 2', 'answer whole: 4 3 2 1']);
  });

  it('with mail in one section alone is read as a plain one, by the count of that section', () => {
    const s = scene(box(3), { divided: 'important' });
    s.read();
    s.sched.advance(20_000);
    expect(s.more().at(-1)).toBe('answer whole: 3 2 1');
    expect(s.gmail.address).toBe('inbox');
  });

  it('has no row of a list in it that is not on show', () => {
    const s = scene(box(4).map((f, i) => ({ ...f, important: i % 2 === 1 })), { divided: 'important' });
    s.sched.advance(3_000);
    const view = s.gmail.doc.querySelector<HTMLElement>('div[role="main"]')!;
    expect(rowEls(view).length).toBe(4);
    view.querySelector<HTMLElement>('.ae4')!.style.display = 'none';
    expect(rowEls(view).length).toBe(2);
  });

  it('has our screen give way as soon as the user goes to another tab, whether or not that is a view of its own', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    expect(s.engine.atHome()).toBe(true);
    s.gmail.visit('category/social');
    expect(s.engine.atHome()).toBe(false);
    s.gmail.visit('inbox');
    s.sched.advance(1_000);
    expect(s.engine.atHome()).toBe(true);
  });

  it('is read the same where a further page of a search comes up in the view of the first', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 });
    s.gmail.oneView = true;
    s.read();
    s.sched.advance(20_000);
    expect(s.more().at(-1)).toBe('answer whole: 7 6 5 4 3 2 1');
  });

  it('is read to its end where the last page is full, and where Gmail does not count at all', () => {
    for (const many of [0, 1]) {
      const s = scene(box(6), { social: [6, 3], page: 3, quirks: { many } });
      s.read();
      s.sched.advance(20_000);
      expect(s.more().at(-1), String(many)).toBe('answer whole: 6 5 4 3 2 1');
    }
  });

  it('does not miss the row that moved up to a page already read: the pages are gone through again', () => {
    const s = scene(box(9), { social: [6, 3], page: 3 });
    s.read();
    s.until(() => s.gmail.address === `${ALL_HASH}/p3`);
    leaves(s, 5);
    s.sched.advance(25_000);
    // (4 stood first on the third page, and moved to the second.)
    expect(s.more().at(-1)).toBe('answer whole: 9 8 7 6 4 3 2 1');
  });

  it('where Gmail does not count, takes nothing for gone that was not looked for twice', () => {
    const s = scene(box(9), { social: [6, 3], page: 3, quirks: { many: 1 } }).begin();
    s.read();
    s.until(() => s.gmail.address === `${ALL_HASH}/p3`);
    leaves(s, 5);
    s.until(() => s.more().some((x) => x.startsWith('answer whole')) || s.gmail.address === 'inbox');
    s.sched.advance(100);
    expect(nums(s.engine['inbox'].facts([...s.engine['inbox']['all']!]))).toBe('9 8 7 6 4 3 2 1');
  });

  it(`is gone through for ${MAX_PAGES} pages and no further: told as not read in full, and not tried again`, () => {
    const s = scene(box(MAX_PAGES + 5), { social: [2], page: 1 });
    s.read();
    s.sched.advance(120_000);
    const said = s.more();
    expect(said.filter((x) => x.startsWith('answer'))).toEqual(['answer: ' + nums(box(MAX_PAGES + 5).slice(0, MAX_PAGES))]);
    expect(s.said.findLast((ev) => ev.type === 'rows' && ev.asked)).toMatchObject({ short: { total: MAX_PAGES + 5, size: 1, most: true } });
    expect(said).not.toContain('stale');
  });

  it('whose search does not come is told as not read in full, and tried again for as long as it takes', () => {
    const s = scene(box(3), { social: [2], quirks: { stalls: 1 } });
    s.read();
    s.sched.advance(1_500 + SEARCH_MS + 2_500);
    expect(s.more()).toEqual(['page: 3 1', 'answer: ']);
    expect(s.gmail.address).toBe('inbox');
    for (let n = 0; n < MAX_RETRIES; n++) {
      s.until(() => s.more().includes('stale'));
      s.read();
      s.sched.advance(SEARCH_MS + 2_500);
    }
    // Only the last answer says that this is not all.
    expect(s.said.flatMap((ev) => (ev.type === 'rows' && ev.asked ? [!!ev.short] : []))).toEqual([false, false, false, true]);
    s.gmail.quirks.stalls = 0;
    s.until(() => s.more().includes('stale'));
    s.read();
    s.sched.advance(SEARCH_MS);
    expect(s.more().at(-1)).toBe('answer whole: 3 2 1');
  });

  it('gives way at once when something else is waited for, and Gmail is back on its list', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 });
    s.read();
    s.until(() => s.gmail.address === `${ALL_HASH}/p2`);
    s.engine.hurry();
    s.sched.advance(300);
    expect(s.more().at(-1)).toBe('answer: 7 6 5');
    s.engine.open(t(6));
    expect(s.until(() => s.gmail.opened === t(6))).toBeLessThan(2_000);
  });

  it('is left alone when the user takes Gmail somewhere else meanwhile, and read again when it is back', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 });
    s.read();
    s.until(() => s.gmail.address === `${ALL_HASH}/p2`);
    s.gmail.visit('starred');
    s.sched.advance(5_000);
    expect([s.gmail.address, s.more().at(-1)]).toEqual(['starred', 'answer: 7 6 5']);
    s.gmail.visit('inbox');
    s.sched.advance(2_000);
    expect(s.more()).toContain('stale');
  });
});

describe('a look at the first page of that search', () => {
  it('has new mail of every tab said in its place, and is all it takes', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 }).begin();
    s.gmail.category.set(t(8), 'Social');
    s.gmail.arrive(mail(t(8)));
    s.engine.freshen();
    s.sched.advance(10_000);
    expect(s.more()).toEqual(['rows: 8 7 6']);
    // (Known from now on: what Primary shows of it later is no reason to look again.)
    s.engine.freshen();
    s.sched.advance(10_000);
    expect(s.more()).toEqual(['rows: 8 7 6']);
  });

  it('is made by itself when Primary shows a new mail: which mail of the other tabs is above it only the search says', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    s.gmail.category.set(t(9), 'Social');
    s.gmail.arrive(mail(t(8)));
    s.gmail.arrive(mail(t(9)));
    s.gmail.catchUp();
    s.sched.advance(5_000);
    expect(s.more()).toEqual(['rows: 9 8 7 6 5 4 3 2 1']);
  });

  it('is what says of a new mail in Primary where it stands, also where our own Refresh brings that mail: of it nothing is said before', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    const { presses } = s.gmail;
    s.engine.freshen();
    s.until(() => s.gmail.presses > presses);
    s.gmail.category.set(t(9), 'Social');
    s.gmail.arrive(mail(t(8)));
    s.gmail.arrive(mail(t(9)));
    s.sched.advance(8_000);
    expect([s.each().at(-1), s.more().at(-1)]).toEqual(['7 5 4 2 1', 'rows: 9 8 7 6 5 4 3 2 1']);
  });

  it('has the whole inbox read when Gmail counts otherwise, and only when its count stands', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 }).begin();
    leaves(s, 3);
    s.engine.freshen();
    s.sched.advance(1_400 + DOUBT_MS / 2);
    expect(s.more()).toEqual(['rows: 7 6 5']);
    s.sched.advance(DOUBT_MS);
    expect(s.more()).toEqual(['stale']);
    s.begin();
    // The count of before, for a moment: no reason to read anything.
    s.gmail.quirks.oldCount = 1;
    s.engine.freshen();
    s.sched.advance(10_000);
    expect(s.more()).toEqual(['rows: 7 6 5']);
  });

  it('gives way to whatever is asked for, and has its turn again after that', () => {
    const s = scene(box(7), { social: [6, 3], page: 3 }).begin();
    s.gmail.category.set(t(8), 'Social');
    s.gmail.arrive(mail(t(8)));
    s.engine.freshen();
    s.until(() => s.gmail.address === ALL_HASH);
    s.engine.open(t(7));
    expect(s.until(() => s.gmail.opened === t(7))).toBeLessThan(2_000);
    s.sched.advance(1_000);
    s.engine.close();
    s.until(() => s.more().includes('rows: 8 7 6'));
  });

  it('is all it takes after a mail of another tab was archived by its id: that is known to be out', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    s.engine.act(1, { type: 'archive' }, [t(6)], 100);
    s.until(() => !s.gmail.box.get(t(6))!.inbox);
    s.sched.advance(3_000);
    s.more();
    s.engine.freshen();
    s.sched.advance(10_000);
    expect(s.more()).toEqual(['rows: 7 5 4 3 2 1']);
  });

  it('is made when the user presses an Undo of Gmail’s that nobody here knows the change of', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    s.engine.act(1, { type: 'archive' }, [t(6)], 100);
    s.until(() => !!s.gmail.doc.getElementById('link_undo'));
    s.sched.advance(2_000);
    // (Another change was told since: which of the two that Undo is for is not known any more.)
    s.engine['answers']['offer'] = null;
    s.more();
    const link = s.gmail.doc.getElementById('link_undo')!;
    s.gmail.byUser(() => link.dispatchEvent(new (s.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent('click', { bubbles: true, cancelable: true })));
    s.sched.advance(5_000);
    expect([s.gmail.box.get(t(6))!.inbox, s.more()]).toEqual([true, ['rows: 7 6 5 4 3 2 1']]);
  });

  it('and a read settle what became of a mail that was archived here and brought back elsewhere: changed by its id after that, it is in the inbox still', () => {
    for (const by of ['look', 'read']) {
      const s = scene(box(7), { social: [6, 3] }).begin();
      s.engine.act(1, { type: 'archive' }, [t(6)], 100);
      s.sched.advance(4_000);
      s.gmail.elsewhere(t(6), { type: 'inbox', from: 'archive' });
      if (by === 'look') s.engine.freshen();
      else s.read();
      s.sched.advance(20_000);
      s.engine.act(2, { type: 'label', label: 'B', on: true }, [t(6)], 200);
      s.sched.advance(4_000);
      expect(s.facts(t(6))?.inbox, by).toBe(true);
    }
  });

  it('is not waited for to say that a mail is back which was in the inbox before', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    s.engine.act(1, { type: 'archive' }, [t(5)], 100);
    s.sched.advance(3_000);
    s.more();
    s.gmail.elsewhere(t(5), { type: 'inbox', from: 'archive' });
    s.gmail.catchUp();
    s.sched.advance(10);
    expect(s.more()).toEqual(['news: 5']);
  });

  it('says that a mail of Primary went which Gmail was told to take out, and looks when nobody told it', () => {
    const s = scene(box(7), { social: [6, 3] }).begin();
    s.engine.act(1, { type: 'archive' }, [t(5)], 100);
    s.sched.advance(3_000);
    const said = s.more();
    expect(said).toContain('gone: 5');
    expect(said.some((x) => x.startsWith('rows'))).toBe(false);
    leaves(s, 4);
    s.gmail.catchUp();
    s.sched.advance(5_000);
    expect(s.more()).toEqual(['rows: 7 6 3 2 1', 'stale']);
  });
});

describe('a star that Gmail blinks off as the page of that search comes', () => {
  it('is told as on', () => {
    /** Ms from the star to the page, and whether the mail has it there. */
    const came: [number, boolean][] = [];
    for (let gap = 700; gap <= 1_000; gap += 20) {
      const s = scene(box(4), { social: [3] }).begin();
      // (It is read once its count is there, which comes a moment after its rows: search.ts. With both at once it was never read in the blink.)
      s.gmail.countMs = [50, 50];
      s.engine.act(1, { type: 'star', on: true }, [t(2)], 100);
      s.until(() => s.said.some((ev) => ev.type === 'told'));
      const told = s.sched.now;
      s.sched.advance(gap);
      const had = s.said.length;
      s.read();
      const page = (): PortEvent | undefined => s.said.slice(had).find((ev) => ev.type === 'rows' && !ev.apart);
      s.until(() => !!page());
      const ev = page()!;
      came.push([s.sched.now - told, ev.type === 'rows' && ev.rows.find((f) => f.id === t(2))!.starred]);
    }
    expect(came.filter(([ms]) => ms > 2_100 && ms < 2_170).length, 'some came in that moment').toBeGreaterThan(0);
    expect(came.filter(([, on]) => !on)).toEqual([]);
  });
});
