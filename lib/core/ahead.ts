/**
 * Which list of Gmail's has the mail the user is most likely to open next.
 * Gmail loads the mail of the list it has on show ahead, from the top down to
 * the 50th (lib/engine/ahead.ts has the numbers), so it is to stand on that
 * one while the user looks at ours:
 * - For a bundle the search for it in the inbox, the same that finds its rows
 *   at the start of a tab (bundleFirst.ts).
 * - For the whole inbox the page of it the cursor is on.
 * - For "View all" the search it is made of.
 * - For Home its own search, where there is one. Where the inbox says all that
 *   is on Home, the page of the inbox.
 *
 * Of a search that has more than one page it is the page the mail is on. Where
 * it stands in the list goes by Gmail's order, not by ours: Home has cards.
 *
 * Only where Gmail does not have that mail already: the mail of its first page,
 * and what was opened in this tab. The cursor's row counts and the few below it
 * (NEAR), for the keys go down. So most of the time, with a small inbox or at
 * the top of a big one, Gmail stays where it is.
 */
import { queryFor } from './allMail';
import { bundleSearch, under } from './bundleFirst';
import type { Core } from './core';
import type { PanelSettings } from './panel';
import type { Runner } from './runner';
import { allOf, HOME, INBOX, searchOf, type ListKey, type ThreadId, type ViewKey } from './types';

/** The one switch: whether Gmail stands on the list the user looks at. */
export const AHEAD_ON = true;
/** So many rows, the cursor's and those below it, are to be loaded. */
export const NEAR = 10;

/** A page (from 1) of a list of Gmail's. */
export interface Place {
  list: ListKey;
  page: number;
}

/** What is on screen, and what is known of the mail. */
export interface Screen {
  key: ViewKey;
  /** Its rows, in our order, and the one the cursor is on. */
  rows: readonly ThreadId[];
  cursor: ThreadId | null;
  /** The whole inbox, in Gmail's order. */
  inbox: readonly ThreadId[];
  /** The search for Home. Null: the inbox says all that is on it. */
  home: ListKey | null;
  /** Every label there is, as far as is known. */
  labels: () => readonly string[];
  grouping: PanelSettings;
}

/** `has`: Gmail has this mail already. `size`: so many rows are on a page of its. Null: Gmail has all of it, or there is no list for it. */
export function placeFor(s: Screen, has: (id: ThreadId) => boolean, size: number): Place | null {
  const at = Math.max(0, s.cursor === null ? 0 : s.rows.indexOf(s.cursor));
  const next = s.rows.slice(at, at + NEAR).find((id) => !has(id));
  if (next === undefined) return null;
  /** The page of `list` it is on, where these are all of the rows of that. */
  const on = (list: ListKey, all: readonly ThreadId[]): Place => ({ list, page: Math.floor(Math.max(0, all.indexOf(next)) / size) + 1 });
  if (s.key === HOME && s.home !== null) return { list: s.home, page: 1 };
  if (s.key === INBOX || s.key === HOME) {
    const place = on(INBOX, s.inbox);
    // (Its first page is where Gmail is anyway.)
    return place.page > 1 ? place : null;
  }
  const label = allOf(s.key);
  if (label !== null) return on(searchOf(queryFor(under(label, s.grouping, s.labels))), s.rows);
  const list = bundleSearch(s.key, s.grouping, s.labels);
  // (In Gmail's order, which that of our rows may differ from.)
  const here = new Set(s.rows);
  return list === null ? null : on(list, s.inbox.filter((id) => here.has(id)));
}

/** What the user looks at, for as long as that is a list and nothing they did is still under way (lib/engine/ahead.ts). Null: an email, or there is something to wait for. */
export function lookedAt(core: Core, runner: Pick<Runner, 'idle'>, settings: () => PanelSettings) {
  return (has: (id: ThreadId) => boolean, size: number): { key: ViewKey; place: Place | null } | null => {
    const { key, cursor, open, guest } = core.view;
    if (!AHEAD_ON || open !== null || guest !== null || core.owes() || !runner.idle()) return null;
    const grouping = settings();
    const labels = (): string[] => [...grouping.pinned, ...core.mail.all().flatMap((id) => core.facts(id)!.labels)];
    return { key, place: placeFor({ key, rows: core.rows(), cursor, inbox: core.rows(INBOX), home: core.homeSearch(), labels, grouping }, has, size) };
  };
}
