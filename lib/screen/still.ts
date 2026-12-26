/**
 * Rows that come into our list never move what the user looks at. While the
 * inbox is read its further pages come in one by one, and Home's search finds
 * mail of any age: rows go in above the place the user is at, or between that
 * place and the top of what is in sight.
 *
 * The browser can hold a list in place by itself, but it goes by the topmost
 * row in sight. Rows that go in below that one push the row under the cursor
 * away, page after page, and when that topmost row goes elsewhere the list
 * runs after it (live 2026-12-25: after F5 on an email and Escape our list ran
 * on by a page's length each time a page was read, until the row under the
 * cursor was out of sight). So the place is counted here
 * (lib/engine/places.ts), and the browser has no say in it (look.ts):
 * - What is held is the row under the cursor while any of it is in sight. Has
 *   the user scrolled away from it, it is the topmost row they see.
 * - A row that went elsewhere itself (its mail has a new reply) is not held.
 *   The rows around it stay.
 * - New mail at the very top of a list that stands at its top is shown, as in
 *   Gmail and in the structure in use: the rows below it make room.
 * - Where rows only leave, and none is seen leaving (motion.ts), the topmost
 *   row in sight stays, as the browser has it.
 */
import { stayed } from '../core/order';
import type { ThreadId } from '../core/types';
import { rowTops, type Cards } from '../engine/places';

/** Our list as it was drawn: its rows, the cards they stand in, how high a row is, how much is in sight, how far it is scrolled, px. */
export interface Drawn {
  ids: readonly ThreadId[];
  cut: Cards;
  high: number;
  sight: number;
  scroll: number;
}

/** So much further down our list has to be scrolled with the rows `ids` in it for the user to see what they saw, px (less when negative). */
export function heldBy(was: Drawn, ids: readonly ThreadId[], cut: Cards, cursor: ThreadId | null): number {
  const atTop = was.scroll <= 0;
  if (atTop && ids[0] !== was.ids[0]) return 0;
  const place = new Map(was.ids.map((id, i) => [id, i]));
  const still = stayed(ids, place);
  const before = rowTops(was.cut, was.ids.length, was.high);
  const seen = was.ids.filter((_, i) => before[i]! + was.high > was.scroll && before[i]! < was.scroll + was.sight);
  let row: ThreadId | undefined = seen[0];
  if (ids.some((id) => !still.has(id))) {
    const those = seen.filter((id) => still.has(id));
    // (Everything in sight went elsewhere, all of it to the same place: the last pages have shown what stands above it.)
    row = cursor !== null && seen.includes(cursor) && (still.has(cursor) || !those.length) ? cursor : those[0];
  }
  const now = row === undefined ? -1 : ids.indexOf(row);
  if (now < 0) return 0;
  const after = rowTops(cut, ids.length, was.high);
  // (A list at its top stays there where the first row gets a heading over it, or loses it.)
  return after[now]! - before[place.get(row!)!]! - (atTop ? after[0]! - before[0]! : 0);
}
