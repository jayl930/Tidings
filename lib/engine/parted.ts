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
 * Under an email a tab was opened on no list is read, that search neither: it
 * would take the email off the screen. What Gmail's own list of the inbox has
 * stands beside it until then, that of Primary as it is, the first rows of
 * all sections as one list (`asOne`).
 *
 * What it goes by, from the structure in use, tried on real Gmail
 * (2026-12-20):
 * - With tabs there is a [role="tablist"] in Gmail's view. The other tabs
 *   have addresses of their own ('#category/social').
 * - With sections there is more than one list in the view (div.ae4), each
 *   with a table and a count of its own.
 * And by what is known of Gmail's ids: the number of a message counts up with
 * the time it came in (not looked up on real Gmail).
 */
import { cleanHash, pagerOf } from './dom';

export type Parted = 'tabs' | 'sections';

/** How Gmail splits the inbox, going by its view of it. Null: it is one list, for all this view shows (a section with nothing in it is none). */
export function partedIn(view: HTMLElement): Parted | null {
  if (view.querySelector('[role="tablist"]')) return 'tabs';
  return [...view.querySelectorAll<HTMLElement>('.ae4')].filter((el) => el.style.display !== 'none' && el.querySelector('tr.zA')).length > 1 ? 'sections' : null;
}

/** Gmail says over its list that there is nothing in it: it is there, and will have no row. */
export const saysEmpty = (view: HTMLElement): boolean => !!view.querySelector('td.TC');

/** Gmail counts mail over that list, and does not say that it is empty. Where none of its rows is known then, Gmail draws them in another way than it did: they cannot be gone by. */
export const saysMore = (view: HTMLElement): boolean => (pagerOf(view)?.to ?? 0) > 0 && !saysEmpty(view);

/**
 * The rows of all sections as one list, newest first as far as they tell: by
 * the number of the last message of each. In its section each row keeps its
 * place, whatever its number: mail that was snoozed is back on top of the
 * inbox with the number it had.
 */
export function asOne<T extends { el: HTMLElement }>(rows: readonly T[]): T[] {
  const last = (row: T): string => row.el.querySelector('[data-legacy-last-message-id]')?.getAttribute('data-legacy-last-message-id')?.padStart(20, '0') ?? '';
  /** What each stands by: its own number, or a higher one of a row further down in its section. */
  const by = new Map<T, string>();
  const below = new Map<Element | null, string>();
  for (const row of [...rows].reverse()) {
    const section = row.el.closest('.ae4');
    const [own, next] = [last(row), below.get(section) ?? ''];
    const number = own > next ? own : next;
    by.set(row, number);
    below.set(section, number);
  }
  return [...rows].sort((a, b) => (by.get(a)! < by.get(b)! ? 1 : by.get(a)! > by.get(b)! ? -1 : 0));
}

/** Gmail's address is that of another tab than Primary, or of a category on its own. */
export const isCategory = (hash: string): boolean => cleanHash(hash).startsWith('category/');
