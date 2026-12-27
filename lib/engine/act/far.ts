/**
 * The way to rows of Gmail's that are not among those it has on show, for
 * what it is to do to them itself, with its own buttons and menus (gmails.ts).
 * Our list has the whole inbox, Gmail's page has one page of it. So Gmail is
 * sent, behind our list (../away.ts), to a list that has every one of these
 * rows. There they are ticked and the button is pressed as on the first page,
 * and once that is over Gmail comes back.
 *
 * Which list that is:
 * - All of them on one further page: that page, by where they stand in the
 *   whole inbox as the core has it. That can be a few rows off: mail that came
 *   in or went a moment ago moves all the others. So where they are not on that
 *   page, a search that has them by their label is next, or else the page
 *   before it and the one after it. (For the first page that is the search for
 *   all of the inbox: the list Gmail keeps of it may be old, a search is not.)
 * - On several pages: the search that has them together by a label, or by
 *   their having none (lib/core/gather.ts says which one, on which of its
 *   pages, and when there is none). It has to have all of them on one page.
 *   Where there is none the user is told that this is why (`apart`): with fewer
 *   of them it works. To go from page to page with a menu for each is no way:
 *   what is picked in the first would have to be picked for them in the next,
 *   and Gmail's Undo is for the last alone.
 * - An inbox that Gmail splits has no such pages. There it is the pages of the
 *   search for all of the inbox, as for a read of it (../sweep.ts).
 *
 * Every one of the rows has to be there, or nothing is ticked: a menu that is
 * for some of them only would be a surprise, and so would half a change.
 *
 * What it goes by, looked up on real Gmail: a further page is loaded anew
 * every time, in 1 to 2s (2026-12-23), and a search for a label is there in
 * 0.57 to 0.78s with all of its rows at once, whose ticks and buttons work with
 * Gmail's column out of sight (2026-12-25, act/gather.ts). That the same goes
 * for the rows of a further page, and for Snooze and Move to in either list, is
 * taken to be so and was not looked up.
 */
import type { Whereabouts } from '../../core/gather';
import { SEARCH, type ThreadId } from '../../core/types';
import type { Away, Trip } from '../away';
import { isList, pageHash, pagerOf, readRows, rowsOnShow, systemNames } from '../dom';
import { ids as idsOf, type Asked, type Pages, type Parts } from '../inbox';
import type { Loop } from '../loop';
import { searchHash } from '../search';
import { ALL_HASH } from '../sweep';

/** How long a list gets to come (a further page takes 1-2s). */
export const FAR_MS = 5_000;
/** So many rows Gmail has on a page where nobody set it, and nothing here tells. */
const SIZE = 50;

/** How many rows Gmail has on a page. (A page that is not full does not say how many would go on it.) */
export function pageSize(home: NonNullable<Pages['home']>): number {
  const count = pagerOf(home.view);
  return count && (count.total === null || count.to < count.total) ? count.to : Math.max(SIZE, home.rows.length);
}

/** The list that has all of them. `rows`: the part of it that is on show, without the copies Gmail keeps of ticked rows in a search. */
export interface There {
  view: HTMLElement;
  rows: HTMLElement;
}

export class Far {
  /** What is known of where the mail stands. Set by whoever has the core. */
  finds: Whereabouts | null = null;
  /** The last it was asked for stand on several pages, and no one list is known to have them. */
  apart = false;
  private trip: Trip | null = null;
  /** Where else they may be. */
  private tries: string[] = [];
  /** What stood in the list that did not have them: it is on show until the next one is in. */
  private was: { view: HTMLElement; rows: string } | null = null;

  constructor(
    private loop: Loop,
    private inbox: Pick<Pages, 'home'> & Pick<Parts, 'parted'> & Pick<Asked, 'isBehind'>,
    private behind: Pick<Away, 'go' | 'further' | 'back' | 'box'>,
  ) {}

  /** Gmail is out there for them, or on its way. */
  get on(): boolean {
    return this.trip !== null;
  }

  /** One of these comes back into the inbox by a z that Gmail was not told of yet: there is no list with it before that. */
  owed(ids: readonly ThreadId[]): boolean {
    return !!this.finds?.owed(ids);
  }

  /** Those of these that are no rows of Gmail's first page belong there, and Gmail was told a moment ago to bring them back: their rows are on their way. (`here`: the rows it has.) */
  nearing(ids: readonly ThreadId[], here: ReadonlySet<ThreadId>): boolean {
    const top = new Set(this.finds?.order().slice(0, here.size + ids.length));
    return !this.inbox.parted && ids.every((id) => here.has(id) || (top.has(id) && this.inbox.isBehind(id)));
  }

  /** Gmail is sent there, from the first page of its inbox. False: there is no list that is known to have all of these, and it stays. */
  go(ids: readonly ThreadId[], whose: object): boolean {
    this.apart = false;
    // (Whoever is in Gmail's search box is about to search: ours would write over what they type.)
    const [to, ...tries] = this.behind.box.isBusy() ? [] : this.lists(ids);
    if (to === undefined) return false;
    this.tries = tries;
    this.was = null;
    this.trip = this.behind.go(to, whose, { ms: FAR_MS });
    return true;
  }

  /**
   * The list with every one of these rows, once Gmail has it on show. `any`:
   * they were found, and the button was pressed, so some may be gone by now.
   * Null: not yet. False: nothing comes of it.
   */
  look(ids: readonly ThreadId[], any: boolean): There | null | false {
    const { trip } = this;
    if (!trip || trip.over || trip.left) return false;
    const { view } = trip;
    if (view && isList(view)) {
      const rows = rowsOnShow(view);
      if (any) return { view, rows };
      const here = idsOf(readRows(rows, systemNames(this.loop.env.doc)));
      if (ids.every((id) => here.includes(id))) return { view, rows };
      // (A list with no rows says so in words, or is not all there yet.)
      const said = here.length > 0 || [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim());
      if (said && !(this.was?.view === view && this.was.rows === here.join())) return this.further(trip, view, here.join());
    }
    return trip.late ? false : null;
  }

  /** It is over: Gmail can come back. */
  back(): void {
    const { trip } = this;
    this.trip = null;
    this.apart = false;
    if (trip) this.behind.back(trip);
  }

  private further(trip: Trip, view: HTMLElement, rows: string): null | false {
    const to = this.tries.shift();
    if (to === undefined) return false;
    this.was = { view, rows };
    this.behind.further(trip, to, FAR_MS);
    return null;
  }

  /** The lists that may have all of them, the likeliest first. */
  private lists(ids: readonly ThreadId[]): string[] {
    const { finds } = this;
    const { home, parted } = this.inbox;
    if (!finds || !home) return [];
    const size = pageSize(home);
    const all = finds.order();
    const at = new Map(all.map((id, i) => [id, i]));
    if (ids.some((id) => !at.has(id))) return [];
    const first = new Set(idsOf(home.rows));
    const pageOf = (id: ThreadId): number => {
      const page = Math.floor(at.get(id)! / size) + 1;
      // (What is not on Gmail's first page is on the second at the least, wherever we have it.)
      return parted ? page : first.has(id) ? 1 : Math.max(2, page);
    };
    const searched = (list: string, p = 1): string => searchHash(list.slice(SEARCH.length)) + (p > 1 ? `/p${p}` : '');
    const n = pageOf(ids[0]!);
    if (ids.some((id) => pageOf(id) !== n)) {
      const found = ids.length <= size ? finds.together(ids, size) : null;
      this.apart = !found;
      return found ? found.pages.map((p) => searched(found.list, p)) : [];
    }
    const key = ids.length <= size ? finds.among(ids) : null;
    const page = (p: number): string => (p === 1 ? ALL_HASH : parted ? `${ALL_HASH}/p${p}` : pageHash(p));
    const beside = [n - 1, n + 1].filter((p) => p >= 1 && (p - 1) * size < all.length);
    return [page(n), ...(key ? [searched(key)] : beside.map(page))];
  }
}
