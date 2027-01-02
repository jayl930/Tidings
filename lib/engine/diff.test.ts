/**
 * What changed between two readings of the first page of the inbox: which
 * rows Gmail drew anew, and which conversations it took out, as far as
 * the page alone can tell.
 */
import { describe, expect, it } from 'vitest';
import { rng } from '../sim/sched';
import type { Facts } from '../core/types';
import type { Row } from './dom';
import { diff, unmoved } from './inbox';

/** A row of Gmail's own: the element stands for the `tr` it is. */
const row = (n: number, more: Partial<Facts> = {}, el: object = {}): Row => {
  const id = 't' + n;
  const facts: Facts = { id, inbox: true, unread: false, starred: false, important: false, attachment: false, labels: [], labelColors: {}, senders: ['S'], subject: 's', ...more };
  return { id, legacy: 'x' + n, facts, el: el as HTMLElement };
};
/** The same row of Gmail's read again: the same element, saying what it says now. */
const again = (r: Row, more: Partial<Facts> = {}): Row => ({ ...r, facts: { ...r.facts, ...more } });
const names = (rows: readonly Row[]) => rows.map((r) => r.id);

describe('two readings of the first page', () => {
  const [a, b, c, d] = [row(1), row(2), row(3), row(4)];

  it('say nothing when nothing changed', () => {
    expect(diff([a, b, c], [again(a), again(b), again(c)])).toEqual({ news: [], gone: [], lost: [], changed: false });
    expect(diff([], [])).toEqual({ news: [], gone: [], lost: [], changed: false });
  });

  it('tell a row that says something else', () => {
    const out = diff([a, b, c], [again(a), again(b, { unread: true }), again(c)]);
    expect(names(out.news)).toEqual(['t2']);
    expect(out).toMatchObject({ gone: [], lost: [], changed: true });
  });

  it('tell a row that is new on the page, and which rows it pushed over the end', () => {
    const n = row(9);
    const out = diff([a, b, c], [n, again(a), again(b)]);
    expect(names(out.news)).toEqual(['t9']);
    // c is no longer on the page and no row that stood below it is: pushed off, or taken out, there is no telling.
    expect(out).toMatchObject({ gone: [], lost: ['t3'], changed: true });
  });

  it('tell a conversation as taken out when a row that stood below it is still in its place', () => {
    const out = diff([a, b, c, d], [again(a), again(c), again(d)]);
    expect(out).toMatchObject({ news: [], gone: ['t2'], lost: [], changed: true });
  });

  it('tell the row that came up from the next page as news', () => {
    const e = row(5);
    const out = diff([a, b, c, d], [again(a), again(c), again(d), e]);
    expect(names(out.news)).toEqual(['t5']);
    expect(out).toMatchObject({ gone: ['t2'], lost: [] });
  });

  it('cannot tell where the rows at the end of the page went', () => {
    // (Whether the page holds the whole inbox, so that they were not pushed anywhere, is not for two readings to say.)
    expect(diff([a, b, c], [again(a), again(b)])).toMatchObject({ news: [], gone: [], lost: ['t3'], changed: true });
    expect(diff([a, b, c], [])).toMatchObject({ news: [], gone: [], lost: ['t1', 't2', 't3'], changed: true });
  });

  it('take a conversation whose row Gmail made anew for one drawn anew, also when it says the same', () => {
    // Put back at its old place (a move to the inbox undone elsewhere), or put at the top by a new reply.
    const back = row(2);
    expect(names(diff([a, b, c], [again(a), back, again(c)]).news)).toEqual(['t2']);
    const top = row(3, { unread: true });
    const out = diff([a, b, c], [top, again(a), again(b)]);
    expect(names(out.news)).toEqual(['t3']);
    expect(out).toMatchObject({ gone: [], lost: [] });
  });

  it('take a row put above rows it stood below for one drawn anew, and not for a sign of where others went', () => {
    // Gmail moved its own row of c to the top: c is news, and it says nothing about b, which left.
    const out = diff([a, b, c, d], [again(c), again(a), again(d)]);
    expect(names(out.news)).toEqual(['t3']);
    expect(out).toMatchObject({ gone: ['t2'], lost: [] });
    // With c moved up and nothing below b in its place, b may have been pushed off as well.
    const less = diff([a, b, c], [again(c), again(a)]);
    expect(names(less.news)).toEqual(['t3']);
    expect(less).toMatchObject({ gone: [], lost: ['t2'] });
  });

  it('take a page drawn anew altogether for all news, and no row for taken out', () => {
    const fresh = [row(1), row(2), row(4)];
    const out = diff([a, b, c, d], fresh);
    expect(names(out.news)).toEqual(['t1', 't2', 't4']);
    expect(out).toMatchObject({ gone: [], lost: ['t3'], changed: true });
  });

  it('notice that the order changed though every row says the same', () => {
    const out = diff([a, b], [again(b), again(a)]);
    expect(out.changed).toBe(true);
    expect(names(out.news)).toEqual(['t2']);
  });

  it('tell several at once', () => {
    const n = row(9);
    const e = row(5);
    const out = diff([a, b, c, d], [n, again(a, { starred: true }), again(d), e]);
    expect(names(out.news)).toEqual(['t9', 't1', 't5']);
    expect(out).toMatchObject({ gone: ['t2', 't3'], lost: [], changed: true });
  });
});

describe('a row Gmail draws anew', () => {
  const [a, b, c] = [row(1), row(2, { unread: true }), row(3)];

  it('is the one that stood there, where the whole page is drawn anew around it, and also where rows above and below it left or came', () => {
    const now = [row(1), row(2, { unread: true }), row(3)];
    expect([...unmoved([a, b, c], now)]).toEqual(['t1', 't2', 't3']);
    // (Its label is on it now, and it was read meanwhile.)
    const changed = row(2, { labels: ['A'] });
    expect(unmoved([a, b, c], [row(9), changed]).has(changed.id)).toBe(true);
  });

  it('is there again, with something new in it, where it came up in the list or turned unread', () => {
    const top = row(3);
    expect(unmoved([a, b, c], [top, again(a), again(b)]).has(top.id)).toBe(false);
    const down = row(1);
    expect(unmoved([a, b, c], [again(b), down, again(c)]).has(down.id)).toBe(false);
    const unread = row(3, { unread: true });
    expect(unmoved([a, b, c], [again(a), again(b), unread]).has(unread.id)).toBe(false);
  });

  it('is told by every other row that was there before, wherever in the list', () => {
    const rand = rng(7);
    const some = (): Row[] => Array.from({ length: 8 }, (_, i) => row(i, { unread: rand() < 0.3 })).filter(() => rand() < 0.8).sort(() => (rand() < 0.85 ? 0 : rand() - 0.5));
    for (let n = 0; n < 500; n++) {
      const [was, now] = [some(), some()];
      const at = (rows: readonly Row[], r: Row): number => rows.findIndex((x) => x.id === r.id);
      const stay = now.filter((r) => {
        const old = was[at(was, r)];
        return !!old && !(r.facts.unread && !old.facts.unread) && now.every((x) => at(was, x) < 0 || at(now, x) < at(now, r) === at(was, x) < at(was, r));
      });
      expect([...unmoved(was, now)].sort(), `${n}: ${names(was)} ${names(now)}`).toEqual(names(stay).sort());
    }
  });
});
