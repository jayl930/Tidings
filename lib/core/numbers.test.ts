import { describe, expect, it } from 'vitest';
import { mail as conversation } from '../sim/world';
import { MOST, Numbers, VAIN, type Said } from './numbers';
import type { Facts, ThreadId } from './types';

const t = (n: number): ThreadId => 'thread-f:' + n;

/** What we have of the mail, and what Gmail's menu says. */
function menu(mails: Facts[], inbox: number | null, labels: Record<string, number> = {}, hidden: string[] = []) {
  const box = new Map(mails.map((f) => [f.id, f]));
  const unheard = new Set<ThreadId>();
  const numbers = new Numbers({ all: () => [...box.keys()], shown: (id) => box.get(id), unheard: (id) => unheard.has(id) }, () => hidden);
  const m = {
    numbers,
    /** Gmail's server may not know of the last change to these. */
    unheard,
    says: { inbox, labels: new Map(Object.entries(labels)) } as Said,
    set: (n: number, more: Partial<Facts>) => void box.set(t(n), { ...(box.get(t(n)) ?? conversation(t(n))), ...more }),
    /** Gmail's menu says something else. */
    menu: (inbox: number | null, labels: Record<string, number> = {}) => void (m.says = { inbox, labels: new Map(Object.entries(labels)) }),
    asks: () => numbers.asks(m.says)?.labels ?? null,
    answers: (labels: string[], rows: Facts[], complete = true) => numbers.answered({ labels }, m.says, rows, complete),
  };
  numbers.settle(m.says);
  return m;
}
const unread = (n: number, ...labels: string[]): Facts => conversation(t(n), labels);
const read = (n: number, ...labels: string[]): Facts => conversation(t(n), labels, { unread: false });

describe("what the numbers in Gmail's menu tell", () => {
  it('nothing, where they stand as they did, however far from ours', () => {
    const m = menu([unread(1, 'Work'), read(2)], 1, { Work: 40, News: 7 });
    expect(m.asks()).toBeNull();
    // Done here, both move.
    m.set(1, { unread: false });
    m.menu(0, { Work: 39, News: 7 });
    expect(m.asks()).toBeNull();
    // Archived here it still counts for its label, as with Gmail.
    m.set(2, { unread: true, labels: ['News'] });
    m.menu(1, { Work: 39, News: 8 });
    expect(m.asks()).toBeNull();
    m.set(2, { inbox: false });
    m.menu(0, { Work: 39, News: 8 });
    expect(m.asks()).toBeNull();
  });

  it('that something was changed elsewhere, where one moved and ours did not: those labels are read, and it ends there', () => {
    const m = menu([unread(1, 'Work'), read(2, 'Home/a')], 1, { Work: 40, 'Home/a': 0 });
    m.menu(2, { Work: 40, 'Home/a': 1 });
    expect(m.asks()).toEqual(['Home/a']);
    expect(m.numbers.search(['Home/a'])).toContain('in:inbox label:');
    m.set(2, { unread: true });
    m.answers(['Home/a'], [unread(2, 'Home/a')]);
    expect(m.asks()).toBeNull();
    // Also where nothing was found for it.
    m.menu(2, { Work: 41, 'Home/a': 1 });
    expect(m.asks()).toEqual(['Work']);
    m.answers(['Work'], [unread(1, 'Work')]);
    expect(m.asks()).toBeNull();
  });

  it("the whole inbox is read where the inbox's number alone moved, or by more than the labels'", () => {
    const m = menu([unread(1, 'Work'), read(2), read(3)], 1, { Work: 40 });
    m.menu(2, { Work: 40 });
    expect(m.asks()).toEqual([]);
    m.set(2, { unread: true });
    m.numbers.settle(m.says);
    expect(m.asks()).toBeNull();
    m.menu(0, { Work: 39 });
    expect(m.asks()).toEqual([]);
  });

  it('being right is enough for the inbox, and a number that comes after what we have seen already tells nothing', () => {
    // The Refresh has shown it first, the number says it later.
    const m = menu([read(1, 'Work')], 0, { Work: 40 });
    m.set(1, { unread: true });
    expect(m.asks()).toBeNull();
    m.menu(1, { Work: 41 });
    expect(m.asks()).toBeNull();
    // Wrong from the start, and then right.
    const wrong = menu([read(1)], 3);
    wrong.menu(0);
    expect(wrong.asks()).toBeNull();
  });

  it('a number that moved for what was done here does not count as moved, where we have new mail before Gmail counts it', () => {
    const m = menu([unread(1, 'Work')], 1, { Work: 40 });
    m.set(1, { unread: false });
    m.menu(0, { Work: 39 });
    m.numbers.note(m.says);
    m.set(2, { labels: ['Work'] });
    expect(m.asks()).toBeNull();
    m.menu(1, { Work: 40 });
    expect(m.asks()).toBeNull();
  });

  it('the whole inbox is read when the search lacks mail we show under that label, but not for mail it may have as it was before', () => {
    const m = menu([unread(1, 'Work'), unread(2, 'Work')], 2, { Work: 2 });
    m.menu(2, { Work: 1 });
    expect(m.asks()).toEqual(['Work']);
    m.answers(['Work'], [unread(1, 'Work')]);
    expect(m.asks()).toEqual([]);
    m.set(2, { labels: [] });
    m.numbers.settle(m.says);
    expect(m.asks()).toBeNull();
    const own = menu([unread(1, 'Work'), unread(2, 'Work')], 2, { Work: 2 });
    own.menu(2, { Work: 1 });
    own.asks();
    own.unheard.add(t(2));
    own.answers(['Work'], [unread(1, 'Work')]);
    expect(own.asks()).toBeNull();
    // Nor where it has more than it shows.
    own.menu(2, { Work: 0 });
    own.asks();
    own.answers(['Work'], [unread(1, 'Work')], false);
    expect(own.asks()).toBeNull();
  });

  it(`a line that moved ${VAIN} times for nothing is not listened to any more, until it is right again or tells of something`, () => {
    const m = menu([read(1, 'News')], 0, { News: 7 });
    for (let n = 1; n <= VAIN; n++) {
      m.menu(0, { News: 7 + n });
      expect(m.asks()).toEqual(['News']);
      m.answers(['News'], [read(1, 'News')]);
    }
    m.menu(0, { News: 20 });
    expect(m.asks()).toBeNull();
    // The inbox's own number moved with it: that is something.
    m.menu(1, { News: 21 });
    expect(m.asks()).toEqual(['News']);
  });

  it('cut short, it is asked for again, and does not count as in vain', () => {
    const m = menu([read(1, 'News')], 0, { News: 7 });
    m.menu(0, { News: 8 });
    for (let n = 0; n < 5; n++) {
      expect(m.asks()).toEqual(['News']);
      m.numbers.cut({ labels: ['News'] });
    }
    // One that came to nothing by itself is not.
    expect(m.asks()).toEqual(['News']);
    m.numbers.failed({ labels: ['News'] }, m.says);
    expect(m.asks()).toBeNull();
  });

  it(`for more than ${MOST} labels at once the whole inbox is read; a hidden one, one that is new in the menu, and an inbox it does not say are left alone`, () => {
    const many = (n: number, by: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['l' + i, 5 + by]));
    const m = menu([], 0, many(MOST + 1, 0));
    m.menu(0, many(MOST + 1, 1));
    expect(m.asks()).toEqual([]);
    const few = menu([], 0, many(MOST, 0));
    few.menu(0, many(MOST, 1));
    expect(few.asks()).toHaveLength(MOST);
    const hidden = menu([], null, { Work: 1 }, ['Work']);
    hidden.menu(null, { Work: 2, New: 4 });
    expect(hidden.asks()).toBeNull();
    hidden.menu(null, { Work: 2, New: 5 });
    expect(hidden.asks()).toEqual(['New']);
  });
});
