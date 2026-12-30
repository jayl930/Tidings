/** An inbox that is not read in full: how much of it is counted, of how many. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import { INBOX, searchOf, type Facts } from './types';

const ROWS = [1, 2, 3, 4].map((n) => mail('m' + n));

/** The answer to a read of the inbox that did not come to its end. */
function core() {
  const c = new Core(() => DEFAULT_PANEL);
  const read = (rows: Facts[], complete: boolean, short?: { total: number | null; size: number }): void => c.loaded(INBOX, c.mail.tick(), rows, complete, true, undefined, short);
  return { c, read };
}

describe('an inbox that is known in part', () => {
  it('is counted as far as it is known, and what is not known stays as much while mail goes and comes', () => {
    const { c, read } = core();
    expect(c.inboxShort()).toBeNull();
    read(ROWS, false, { total: 10, size: 2 });
    expect(c.inboxShort()).toEqual({ seen: 4, total: 10, most: false });
    c.show(INBOX);
    c.actOn(['m2'], { type: 'archive' });
    expect(c.inboxShort()).toEqual({ seen: 3, total: 9, most: false });
    // (New mail stands on top of Gmail's first page, and that is said before it is news.)
    const page = [mail('n1'), mail('n2'), ROWS[0]!];
    c.observed(INBOX, 0, page, false);
    c.news(INBOX, page.slice(0, 2));
    expect(c.inboxShort()).toEqual({ seen: 5, total: 11, most: false });
  });

  it('and gets to be more of the same number as the missing ones come in, for it is read again by itself', () => {
    const { c, read } = core();
    read(ROWS, false, { total: 10, size: 2 });
    c.news(INBOX, [mail('o1'), mail('o2')]);
    expect(c.inboxShort()).toEqual({ seen: 6, total: 10, most: false });
    c.news(INBOX, [3, 4, 5, 6].map((n) => mail('o' + n)));
    expect(c.inboxShort()).toBeNull();
  });

  it('is of nobody knows how many where Gmail does not count', () => {
    const { c, read } = core();
    read(ROWS, false, { total: null, size: 50 });
    expect(c.inboxShort()).toEqual({ seen: 4, total: null, most: false });
  });

  it('is so until all of it is known, from a read or from the one page Gmail has it on; a read that is made again says nothing of it', () => {
    for (const whole of [(c: Core) => c.loaded(INBOX, c.mail.tick(), ROWS, true, true), (c: Core) => c.observed(INBOX, c.mail.tick(), ROWS, true)]) {
      const { c, read } = core();
      read(ROWS, false);
      expect(c.inboxShort()).toBeNull();
      read(ROWS, false, { total: 10, size: 2 });
      read(ROWS.slice(0, 2), false);
      c.loaded(searchOf('is:starred'), c.mail.tick(), [], true, true);
      expect(c.inboxShort()?.total).toBe(10);
      whole(c);
      expect(c.inboxShort()).toBeNull();
    }
  });

  it('is not said where as many are known as Gmail counts', () => {
    const { c, read } = core();
    read(ROWS, true);
    read(ROWS.slice(0, 2), false, { total: 4, size: 2 });
    expect(c.inboxShort()).toBeNull();
  });
});
