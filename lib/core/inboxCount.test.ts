/** How many the inbox has while not all of it was read, by Gmail's count over its first page and the rows that came since. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { byId, INBOX, searchOf, type Facts, type Total } from './types';

const rows = (...ids: string[]): Facts[] => ids.map((id) => mail(id));

/** Gmail's first page is there, two rows of five. (Null: Gmail has not written its count yet.) */
function core(of: Total | null = { of: 5 }): Core {
  const c = new Core(() => DEFAULT_PANEL);
  c.observed(INBOX, 0, rows('e', 'd'), false, of ?? undefined);
  return c;
}
/** How many rows there are, and how many are to come. */
const now = (c: Core): [number, number | string | null] => [c.rows(INBOX).length, c.toCome()];

describe('how many conversations of the inbox are still to come', () => {
  it('is what Gmail counts beyond its first page, and less with each one a page or a search brings', () => {
    const c = core();
    expect(now(c)).toEqual([2, 3]);
    c.news(INBOX, rows('c', 'd'));
    expect(now(c)).toEqual([3, 2]);
    // (What a search finds that is not in the inbox is none of them.)
    c.loaded(searchOf('is:starred'), c.mail.tick(), [...rows('b'), mail('x', [], { inbox: false })], true, true);
    expect(now(c)).toEqual([4, 1]);
    c.loaded(INBOX, c.mail.tick(), rows('e', 'd', 'c', 'b', 'a'), true, true);
    expect(now(c)).toEqual([5, 0]);
  });

  it('stays as it is as mail goes and comes, and is one less for the row that moves up from the second page', () => {
    const c = core();
    c.act({ type: 'archive' });
    expect(now(c)).toEqual([1, 3]);
    c.observed(INBOX, 0, rows('d', 'c'), false);
    expect(now(c)).toEqual([2, 2]);
    c.observed(INBOX, 0, rows('f', 'd', 'c'), false);
    expect(now(c)).toEqual([3, 2]);
  });

  it('counts the email being read that no page has shown yet: it is there, and has no row', () => {
    const own = (c: Core, inbox = true): void => c.loaded(byId(['b']), c.mail.tick(), [mail('b', [], { inbox })], false);
    const c = core();
    c.entered('b');
    own(c);
    // (Three are known, one of them without a row: two rows and three more are five.)
    expect(now(c)).toEqual([3, 3]);
    c.close();
    expect(now(c)).toEqual([3, 3]);
    c.point('e');
    expect(now(c)).toEqual([2, 3]);

    // It gets its row; or is archived; or is not in the inbox by its own word.
    for (const [then, is] of [
      [(d: Core) => d.news(INBOX, rows('d', 'c', 'b')), [4, 1]],
      [(d: Core) => d.act({ type: 'archive' }), [2, 2]],
      [(d: Core) => own(d, false), [2, 3]],
    ] as const) {
      const d = core();
      d.entered('b');
      own(d);
      then(d);
      expect(now(d)).toEqual(is);
    }
  });

  it('is counted past what was known before Gmail wrote its count', () => {
    const c = core(null);
    c.news(INBOX, rows('c'));
    expect(now(c)).toEqual([3, null]);
    c.observed(INBOX, 0, rows('e', 'd'), false, { of: 5 });
    expect(now(c)).toEqual([3, 2]);
  });

  it("is Gmail's word where it does not count", () => {
    expect(now(core({ says: 'many' }))).toEqual([2, 'many']);
  });

  it("is nothing once all of it was read, whatever Gmail's count says after that", () => {
    const c = core();
    c.loaded(INBOX, c.mail.tick(), rows('e', 'd', 'c'), true, true);
    c.observed(INBOX, 0, rows('e', 'd'), false, { of: 5 });
    expect(now(c)).toEqual([3, 0]);
  });
});
