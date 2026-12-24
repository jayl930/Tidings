/**
 * What changed between two readings of the first page of the inbox: which
 * rows Gmail drew anew, and which conversations it took out, as far as
 * the page alone can tell.
 */
import { describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import type { Row } from './dom';
import { diff, stands } from './inbox';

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
    for (const r of now) expect(stands(r, [a, b, c], now), r.id).toBe(true);
    // (Its label is on it now, and it was read meanwhile.)
    const changed = row(2, { labels: ['A'] });
    expect(stands(changed, [a, b, c], [row(9), changed])).toBe(true);
  });

  it('is there again, with something new in it, where it came up in the list or turned unread', () => {
    const top = row(3);
    expect(stands(top, [a, b, c], [top, again(a), again(b)])).toBe(false);
    const down = row(1);
    expect(stands(down, [a, b, c], [again(b), down, again(c)])).toBe(false);
    const unread = row(3, { unread: true });
    expect(stands(unread, [a, b, c], [again(a), again(b), unread])).toBe(false);
  });
});
