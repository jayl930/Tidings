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
 *   The rows around it stay. So too where it goes further down: a row that
 *   came back at a wrong place is put right by the next reading. Held then,
 *   the row under the cursor had the whole list jump by as many rows with
 *   nobody touching anything (e2e/v2-hammer.mjs, seed 21).
 * - New mail at the very top of a list that stands at its top is shown, as in
 *   Gmail and in the structure in use: the rows below it make room.
 * - And a list at its top stays there for as long as the row under the cursor
 *   is in sight then. Mail that came back over that row 2.6s after F5 and
 *   Escape had the whole list scroll by one row, and the first one went out of
 *   sight, with nobody touching anything (e2e/v2-hammer.mjs, seed 4 with
 *   `reload`). Gmail's own list does not scroll for that either.
 * - Where rows only leave, and none is seen leaving (motion.ts), the topmost
 *   row in sight stays, as the browser has it.
 *
 * An email that was read and closed is no reason either for the list to stand
 * somewhere else than before it (`asBefore`). Beside an email the rows are
 * twice as high, and the list goes its own ways after the cursor there: a row
 * brought to the middle by j was in the middle after Escape too, 340px off
 * (live round 19, after j and k back to the same row). So how our list stood
 * is noted as an email changes its shape or takes its place, and it stands
 * so again, with what came in or left meanwhile counted in. Only where the
 * user has gone on to a row that is not in sight there does that row stay
 * where it is.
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

/** This row alone went elsewhere, up or down: without it every row there was is in its order still. (`stayed` goes by mail that moves up, and takes the rows it went below for the ones that moved.) */
function went(row: ThreadId, ids: readonly ThreadId[], place: ReadonlyMap<ThreadId, number>): boolean {
  const kept = ids.filter((id) => place.has(id));
  const inOrder = (those: readonly ThreadId[]): boolean => those.every((id, i) => !i || place.get(those[i - 1]!)! < place.get(id)!);
  return !inOrder(kept) && inOrder(kept.filter((id) => id !== row));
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
    if (row === cursor && row !== undefined && went(row, ids, place)) row = seen.find((id) => id !== cursor) ?? row;
  }
  const now = row === undefined ? -1 : ids.indexOf(row);
  if (now < 0) return 0;
  const after = rowTops(cut, ids.length, was.high);
  if (atTop && after[now]! + was.high <= was.sight) return 0;
  // (A list at its top stays there where the first row gets a heading over it, or loses it.)
  return after[now]! - before[place.get(row!)!]! - (atTop ? after[0]! - before[0]! : 0);
}

/** How far our list has to be scrolled to stand as it did before an email was read, px. Null: the row under the cursor would not be in sight there. */
export function asBefore(was: Drawn, ids: readonly ThreadId[], cut: Cards, cursor: ThreadId | null): number | null {
  const scroll = Math.max(0, was.scroll + heldBy(was, ids, cut, cursor));
  const at = cursor === null ? undefined : rowTops(cut, ids.length, was.high)[ids.indexOf(cursor)];
  return at === undefined || (at >= scroll && at + was.high <= scroll + was.sight) ? scroll : null;
}
