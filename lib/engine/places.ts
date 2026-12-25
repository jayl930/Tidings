/**
 * Where the rows of our own list stand in it. It is counted, not asked of
 * the page: every row is as high as the next one (copy.ts, sizeRows), and
 * asking the page of a long list costs the whole list.
 *
 * A plain list has its rows one right under the other. In Home they stand
 * in cards, one for each section: a tinted box with a heading over its
 * rows. The numbers are those of the structure in use (lib/home/view.ts):
 * the heading is 44px high, 8px are left under a card's last row, and 16px
 * between two cards and under the last one. What draws the cards is in
 * cards.ts. Whoever needs to know where a row stands has it from here:
 * which rows are drawn (copy.ts), and the motion of the rows
 * (lib/screen/motion.ts).
 */
import type { ThreadId } from '../core/types';

/** The heading of a card, from the card's upper edge to its first row, px. */
export const HEAD = 44;
/** What a card has under its last row, px. */
export const FOOT = 8;
/** Between two cards, and under the last one, px. */
export const GAP = 16;

/** On the first row of a card, which has the heading's room above it: in the topmost card ("top"), and in one under another card ("next"). */
export const FIRST = 'data-tidings-first';

/** A card: the name in its heading, and how many rows of our list stand in it. */
export interface Card {
  id: string;
  name: string;
  rows: number;
}
/** The cards the rows of our list stand in, from the top. Null: it is one plain list. */
export type Cards = readonly Card[] | null;

/** Where something stands in our list: how far down it, and how much of it it takes, px. */
export interface Spot {
  at: number;
  high: number;
}

/** The two parts of a card that move by themselves, as they are named among the rows: its upper edge with the heading, and its lower edge. */
export const headOf = (card: Pick<Card, 'id'>): string => 'head:' + card.id;
export const footOf = (card: Pick<Card, 'id'>): string => 'foot:' + card.id;

/** How far down our list each of its `n` rows stands, px, a row being `high`. */
export function rowTops(cards: Cards, n: number, high: number): number[] {
  const tops: number[] = [];
  /** What stands above the next row and is no row. */
  let more = 0;
  for (const c of cards ?? [{ rows: n }]) {
    if (cards) more += HEAD;
    for (let i = 0; i < c.rows; i++) tops.push(tops.length * high + more);
    more += FOOT + GAP;
  }
  return tops;
}

/** How long our list is, px: its `n` rows, and what the cards have around them, the room under the last one too. */
export const longIs = (cards: Cards, n: number, high: number): number => n * high + (cards?.length ?? 0) * (HEAD + FOOT + GAP);

/** Where everything in our list stands: each row, by its conversation, and the parts of the cards. (The upper edge goes for the whole card: it is in sight when any of it is.) */
export function spotsOf(ids: readonly ThreadId[], cards: Cards, high: number): Map<string, Spot> {
  const tops = rowTops(cards, ids.length, high);
  const spots = new Map<string, Spot>(ids.map((id, i) => [id, { at: tops[i]!, high }]));
  let i = 0;
  for (const c of cards ?? []) {
    const at = tops[i]! - HEAD;
    const down = HEAD + c.rows * high + FOOT;
    spots.set(headOf(c), { at, high: down });
    spots.set(footOf(c), { at: at + down, high: 0 });
    i += c.rows;
  }
  return spots;
}

/** The rows both lists have stand in the same card in both. */
export function sameCards(before: readonly ThreadId[], was: Cards, after: readonly ThreadId[], is: Cards): boolean {
  if (!was || !is) return was === is;
  const cardOf = (ids: readonly ThreadId[], cards: readonly Card[]): Map<ThreadId, string> => {
    let i = 0;
    return new Map(cards.flatMap((c) => ids.slice(i, (i += c.rows)).map((id) => [id, c.id] as const)));
  };
  const had = cardOf(before, was);
  return [...cardOf(after, is)].every(([id, card]) => (had.get(id) ?? card) === card);
}
