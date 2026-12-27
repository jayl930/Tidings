import { describe, expect, it } from 'vitest';
import { HEAD } from '../engine/places';
import { asBefore, heldBy, type Drawn } from './still';

/** Rows named by letters, 40 px each, five of them in sight. */
const list = (ids: string, scroll: number, more: Partial<Drawn> = {}): Drawn => ({ ids: [...ids], cut: null, high: 40, sight: 200, scroll, ...more });
const by = (was: Drawn, ids: string, cursor: string | null, cut: Drawn['cut'] = null): number => heldBy(was, [...ids], cut, cursor) / was.high;

describe('rows come into our list, and what the user looks at stays', () => {
  it('above what is in sight: the list goes with them, below it nothing happens', () => {
    expect(by(list('abcdefghij', 120), 'aXYbcdefghij', 'e')).toBe(2);
    expect(by(list('abcdefghij', 120), 'abcdefghijXYZ', 'e')).toBe(0);
  });

  it('between the topmost row in sight and the cursor: the row under the cursor is held', () => {
    expect(by(list('abcdefghij', 120), 'abcdXYZefghij', 'g')).toBe(3);
    // Scrolled away from it, or with none: the topmost row in sight.
    for (const cursor of ['a', 'j', null]) expect(by(list('abcdefghij', 120), 'abcdXYZefghij', cursor)).toBe(0);
  });

  it('a row that went elsewhere is not run after, and what is around it stays', () => {
    // d, the topmost in sight, has a new reply. The cursor is out of sight.
    expect(by(list('abcdefghij', 120), 'dabcefghij', 'a')).toBe(0);
    // So has the one under the cursor.
    expect(by(list('abcdefghij', 120), 'fabcdeghij', 'f')).toBe(1);
  });

  it('nor is the one under the cursor where another has gone up with it: the list does not go to the top after the two', () => {
    // f, with the cursor, and h have a new reply: the reading brings both at once.
    expect(by(list('abcdefghij', 120), 'hfabcdegij', 'f')).toBe(2);
    expect(by(list('abcdefghij', 120), 'fhabcdegij', 'f')).toBe(2);
  });

  it('nor is the row under the cursor held where it alone goes further down: the list does not scroll for it', () => {
    expect(by(list('abcdefghij', 120), 'abcdefghij', 'e')).toBe(0);
    // e stood three rows too high, as a row that was brought back may.
    expect(by(list('abcedfghij', 80), 'abcdfgehij', 'e')).toBe(0);
    // Two rows that trade places: either may be the one that went, and the list stands.
    expect(by(list('abcedfghij', 80), 'abcdefghij', 'e')).toBe(0);
    // With rows that came in above, the list goes with those, and no further.
    expect(by(list('abcedfghij', 80), 'aXYbcdfgehij', 'e')).toBe(2);
  });

  it('all that is in sight stood in the wrong place: the row under the cursor is held all the same', () => {
    // The last rows of the first page stood below those of the next one.
    expect(by(list('abUVWXYZcdefg', 320), 'abcdefgUVWXYZ', 'e')).toBe(-6);
  });

  it('a list at its top shows new mail, and stays there for a row that comes in further down', () => {
    expect(by(list('abcdefghij', 0), 'Xabcdefghij', 'c')).toBe(0);
    // (Also where the row under the cursor goes out of sight for that: they are at the top, and see what comes.)
    for (const cursor of ['e', 'j', null]) expect(by(list('abcdefghij', 0), 'XYabcdefghij', cursor)).toBe(0);
    for (const cursor of ['a', 'c', 'd', 'j', null]) expect(by(list('abcdefghij', 0), 'abXcdefghij', cursor)).toBe(0);
  });

  it('but not where the row under the cursor would be out of sight there: that one is held', () => {
    expect(by(list('abcdefghij', 0), 'abXcdefghij', 'e')).toBe(1);
    expect(by(list('abcdefghij', 0), 'abXYZcdefghij', 'c')).toBe(3);
  });

  it('rows leave and none is seen leaving: the topmost row in sight stays, and with that one gone the list as it is', () => {
    expect(by(list('abcdefghij', 120), 'acdefghij', 'g')).toBe(-1);
    expect(by(list('abcdefghij', 120), 'abcdghij', 'g')).toBe(0);
    expect(by(list('abcdefghij', 120), 'bcefghij', 'g')).toBe(0);
  });

  it('counts the headings of the cards, but at the top of the list, where the first one is to be seen', () => {
    const cards = (...rows: number[]) => rows.map((n, i) => ({ id: `s${i}`, name: `S${i}`, rows: n }));
    const was = { cut: cards(3, 7) };
    expect(heldBy(list('abcdefghij', 120, was), [...'abcXdefghij'], cards(4, 7), 'e')).toBe(40);
    expect(heldBy(list('abcdefghij', 120), [...'abcdefghij'], cards(10), 'a')).toBe(HEAD);
    // (The last row in sight is not all in sight then. Nothing of the heading goes for it.)
    for (const cursor of ['a', 'e']) expect(heldBy(list('abcdefghij', 0), [...'abcdefghij'], cards(10), cursor)).toBe(0);
    expect(heldBy(list('abcdefghij', 0), [...'abXcdefghij'], cards(11), 'e')).toBe(40);
  });
});

describe('an email that was read is closed, and our list stands as it did before', () => {
  const at = (was: Drawn, ids: string, cursor: string | null): number | null => ((to) => to && to / was.high)(asBefore(was, [...ids], null, cursor));

  it('as far down as then, with what came in above and what left counted in', () => {
    expect(at(list('abcdefghij', 120), 'abcdefghij', 'f')).toBe(3);
    expect(at(list('abcdefghij', 120), 'XYabcdefghij', 'f')).toBe(5);
    expect(at(list('abcdefghij', 120), 'bcdefghij', 'f')).toBe(2);
    expect(at(list('abcdefghij', 120), 'abcdefghij', null)).toBe(3);
  });

  it('but not where the row the user went on to is out of sight there, or only half in it', () => {
    expect(['c', 'd', 'h', 'i'].map((cursor) => at(list('abcdefghij', 120), 'abcdefghij', cursor))).toEqual([null, 3, 3, null]);
    expect(['d', 'e', 'h', 'i'].map((cursor) => at(list('abcdefghij', 140), 'abcdefghij', cursor))).toEqual([null, 3.5, 3.5, null]);
  });
});
