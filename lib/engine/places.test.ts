/**
 * Where the rows of our list stand, and the cards they stand in: the
 * numbers of the structure in use (lib/home/view.ts), written out by hand.
 */
import { describe, expect, it } from 'vitest';
import { longIs, rowTops, sameCards, spotsOf, type Card } from './places';

const card = (id: string, rows: number): Card => ({ id, name: id.toUpperCase(), rows });

describe('where the rows of our list stand', () => {
  it('is one right under the other in a plain list', () => {
    expect(rowTops(null, 4, 40)).toEqual([0, 40, 80, 120]);
    expect(rowTops(null, 0, 40)).toEqual([]);
  });

  it('is under the heading of their card, and 24px and a heading further down in the next one', () => {
    // 44 of heading; two rows; 8 under them, 16 between the cards, 44 of heading; and so on.
    expect(rowTops([card('a', 2), card('b', 1), card('c', 2)], 5, 40)).toEqual([44, 84, 192, 300, 340]);
    // Narrow rows are twice as high, the rest is as it was.
    expect(rowTops([card('a', 2), card('b', 1), card('c', 2)], 5, 80)).toEqual([44, 124, 272, 420, 500]);
  });

  it('ends with its last row, and with cards 24px under it', () => {
    expect([longIs(null, 4, 40), longIs(null, 0, 40)]).toEqual([160, 0]);
    // The last of the rows above stands at 340.
    expect(longIs([card('a', 2), card('b', 1), card('c', 2)], 5, 40)).toBe(340 + 40 + 24);
  });
});

describe('what stands in our list', () => {
  it('is its rows, and nothing else in a plain list', () => {
    expect([...spotsOf(['x', 'y'], null, 40)]).toEqual([['x', { at: 0, high: 40 }], ['y', { at: 40, high: 40 }]]);
  });

  it('is the cards too: the upper edge goes for the whole card, the lower one for where it ends', () => {
    const spots = spotsOf(['x', 'y', 'z'], [card('a', 2), card('b', 1)], 40);
    expect(Object.fromEntries(spots)).toEqual({
      'head:a': { at: 0, high: 132 },
      x: { at: 44, high: 40 },
      y: { at: 84, high: 40 },
      'foot:a': { at: 132, high: 0 },
      'head:b': { at: 148, high: 92 },
      z: { at: 192, high: 40 },
      'foot:b': { at: 240, high: 0 },
    });
  });
});

describe('the rows of two lists', () => {
  it('stand in the same cards, whichever of them left or came back', () => {
    const was = [card('a', 2), card('b', 2)];
    expect(sameCards(['1', '2', '3', '4'], was, ['1', '3', '4'], [card('a', 1), card('b', 2)])).toBe(true);
    expect(sameCards(['1', '2', '3', '4'], was, ['1', '2'], [card('a', 2)])).toBe(true);
    expect(sameCards(['1', '2'], [card('a', 2)], ['1', '2', '3', '4'], was)).toBe(true);
  });

  it('do not when a row went over to another card, also with every row where it was in the list', () => {
    const was = [card('a', 2), card('b', 2)];
    expect(sameCards(['1', '2', '3', '4'], was, ['1', '2', '3', '4'], [card('a', 1), card('b', 3)])).toBe(false);
    expect(sameCards(['1', '2', '3', '4'], was, ['1', '2', '4'], [card('a', 1), card('b', 2)])).toBe(false);
  });

  it('do not when one is a plain list and the other is not', () => {
    expect(sameCards(['1'], null, ['1'], null)).toBe(true);
    expect(sameCards(['1'], null, ['1'], [card('a', 1)])).toBe(false);
    expect(sameCards(['1'], [card('a', 1)], ['1'], null)).toBe(false);
  });
});
