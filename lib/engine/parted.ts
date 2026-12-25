/**
 * An inbox that Gmail splits: into tabs by category (Primary, Promotions,
 * Social, Updates, Forums) or into sections under one another (Important
 * first, Unread first, Starred first, Priority, several inboxes). Our list
 * has all mail of the inbox, whatever the kind. Gmail's own list has a part
 * of it only then: that of Primary, or the first rows of each section, and
 * a count that says nothing of the rest.
 *
 * So one like that is read through the search in:inbox (sweep.ts), which has
 * every conversation of the inbox, newest first, in pages, whatever the kind.
 * Between two such reads a look at its first page tells what is new
 * (glance.ts). Gmail stays on its own list all the same: what stands there is
 * changed in its row, and anything else by its id (act/byId.ts).
 *
 * What it goes by, from the structure in use, tried on real Gmail
 * (2026-12-20):
 * - With tabs there is a [role="tablist"] in Gmail's view. The other tabs
 *   have addresses of their own ('#category/social').
 * - With sections there is more than one list in the view (div.ae4), each
 *   with a table and a count of its own.
 */
import { cleanHash } from './dom';

export type Parted = 'tabs' | 'sections';

/** How Gmail splits the inbox, going by its view of it. Null: it is one list, for all this view shows (a section with nothing in it is none). */
export function partedIn(view: HTMLElement): Parted | null {
  if (view.querySelector('[role="tablist"]')) return 'tabs';
  return [...view.querySelectorAll<HTMLElement>('.ae4')].filter((el) => el.style.display !== 'none' && el.querySelector('tr.zA')).length > 1 ? 'sections' : null;
}

/** Gmail's address is that of another tab than Primary, or of a category on its own. */
export const isCategory = (hash: string): boolean => cleanHash(hash).startsWith('category/');
