/**
 * A search of Gmail's, made behind our list: what it finds is read, and
 * Gmail is back on its inbox (away.ts sends it there and back). It is for
 * mail that is not in the inbox any more and still has a place on our
 * screen, and for nothing the user typed. One page of what it finds is
 * read, no more: the first, for Home, or whichever was asked for ("View all"
 * of a bundle, lib/core/allMail.ts).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - Sent to '#search/<words>' Gmail shows the list 1.21-1.32s later, the
 *   first one after a load 1.4-2.3s, and is back on its inbox 0.1s after it
 *   was sent back.
 * - Which list it is does not stand in it: it is the one that came on show
 *   under that address. It is made anew every time, and thrown away once
 *   it is left.
 * - Its rows are right as soon as it is there, as of that moment. Its count
 *   can come a moment later, and be behind. (But for the star of a row, which
 *   Gmail may just then have taken off for a moment: blink.ts. Asked for as a
 *   star is put on, the list of a search comes in that very moment.)
 * - That it found nothing it says in a cell of its own (td.TC). Under rows the
 *   same cell says that Trash or Spam has more that matches (2026-12-08).
 * - Gmail writes the words into its search box: the trip sees to that.
 * - The further pages of a search are '/p2' and so on (2026-12-20). Not looked
 *   up: that Gmail goes to one of them straight from its inbox, and what it
 *   shows for a page after the last one. "Nothing found" and the first page
 *   again both count as that there is no such page.
 * - Sent somewhere right after its list first came, Gmail can come to the end
 *   of loading its inbox only then, and puts that address back (the structure
 *   in use, lib/gmail-dom/startHome.ts, sends it there up to three times).
 *   So does this, until a search has come through once in this tab.
 *
 * And what can keep it from coming, as in the first seconds of a tab, where the
 * rows of a bundle came after 1.8 and 4.2s, and once never (live 2026-12-27,
 * round 24, C1; what Gmail did meanwhile was not seen, so each has its answer):
 * - Gmail lets the address go by: it is said again (unheard.ts), in the time a
 *   search gets anyway.
 * - The rows are there and the count is not: they are the answer without it,
 *   COUNT_MS later. That there are no more than these is not said then.
 * - Gmail is still loading when the time is up: it gets as long again, once.
 */
import { onlyInbox } from '../core/home';
import type { FoundPage } from '../core/port';
import { SEARCH, type ListKey, type ThreadId } from '../core/types';
import type { Ticks } from './act/ticks';
import type { Away, Trip } from './away';
import { isList, pageOf, pagerOf, readFound, totalSaid, type Row, type Where } from './dom';
import { facts, ids, type Found } from './inbox';
import { BACK_MS, type Turn, type Upkeep } from './loop';
import { inOtherWords, isLoading, Unheard } from './unheard';

/** How long the list of a search gets to come before the search counts as one that could not be made. */
export const SEARCH_MS = 8_000;
/** How often Gmail is sent to one where it goes back to its inbox by itself. */
export const SENDS = 3;
/** Rows without a count over them are gone by after this. (It comes with them, or a moment later.) */
export const COUNT_MS = 300;

/** A search that was asked for, and how far it is. */
export interface Search {
  type: 'search';
  list: ListKey;
  stamp: number;
  /** The page of it that was asked for (from 1). Left out: the first, and nothing is said of Gmail's numbers over it. */
  page?: number;
  /** Gmail on its way there. None before it was sent. */
  trip: Trip | null;
  /** Something else is waited for: it ends as soon as it can. */
  hurried: boolean;
  /** Whether Gmail has heard of it. None before it was sent, and none any more once something came of it. */
  unheard: Unheard | null;
  /** When its rows were first seen with no count over them. */
  uncounted: number | null;
  /** It got longer than it gets, for Gmail was still loading. */
  longer: boolean;
}

/** The address of a search, with its words as Gmail writes them there. */
export const searchHash = (words: string): string => 'search/' + encodeURIComponent(words).replace(/%20/g, '+');

export class Searches {
  /** What Gmail said over the last one that found nothing, in the user's language. */
  says: string | null = null;
  /** What the last search for its first page alone found (Home's), and what the pages of the other one did so far, and of which list. */
  private once = new Set<ThreadId>();
  private paged: { list: ListKey; ids: Set<ThreadId> } | null = null;
  /** How often Gmail was sent to one. */
  private sent = 0;
  /** One came through in this tab. */
  came = false;

  constructor(
    private loop: Turn & Pick<Upkeep, 'freshening'>,
    private inbox: Found,
    private ticks: Pick<Ticks, 'leaving'>,
    private behind: Away,
  ) {}

  begin(list: ListKey, stamp: number, page?: number): Search {
    return { type: 'search', list, stamp, page, trip: null, hurried: false, unheard: null, uncounted: null, longer: false };
  }

  /** The search is taken one step further, as things stand at this look. */
  step(job: Search, w: Where): void {
    const { trip } = job;
    // (Whoever comes into Gmail's own search box is about to search: ours is out of the way before they have typed much.)
    if (job.hurried || this.behind.box.isBusy()) return this.answer(job, [], false);
    if (!trip) return this.set(job, w);
    if (trip.over && !this.came && this.sent < SENDS && pageOf(this.loop.env.hash()) === 1) {
      job.trip = null;
      this.loop.limit(BACK_MS);
      return this.set(job, w);
    }
    if (trip.late && !job.longer && isLoading(this.loop.env.doc)) {
      job.longer = true;
      this.behind.longer(trip, SEARCH_MS);
    }
    // Nothing came, or the user has taken Gmail somewhere else.
    if (trip.late || trip.left || trip.over) return this.answer(job, [], false);
    const { view } = trip;
    if (!view || !isList(view)) {
      if (!view && job.unheard?.due()) this.behind.further(trip, this.address(job, job.unheard.times), Math.max(1, SEARCH_MS - job.unheard.age));
      return;
    }
    this.heard(job);
    const rows = this.inbox.steady(readFound(view, onlyInbox(job.list.slice(SEARCH.length))));
    const count = pagerOf(view);
    const nothing = !rows.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim());
    if (!nothing && (!rows.length || !(count || this.countless(job)))) return;
    this.came = true;
    // (Where Trash or Spam has some that match, the cell is about those.)
    if (nothing) this.says = [...view.querySelectorAll('td.TC')].find((td) => !td.querySelector('.ahf'))?.textContent?.trim() || this.says;
    if (job.page === undefined) this.once = new Set(ids(rows));
    else {
      if (this.paged?.list !== job.list) this.paged = { list: job.list, ids: new Set() };
      for (const id of ids(rows)) this.paged.ids.add(id);
    }
    this.inbox.found(rows, new Set([...this.once, ...(this.paged?.ids ?? [])]));
    if (job.page !== undefined && (nothing || (job.page > 1 && count!.from === 1))) return this.answer(job, [], true, { n: job.page, to: 0, total: job.page > 1 ? null : 0, says: '' });
    const page = job.page === undefined ? undefined : { n: job.page, to: count!.to, total: count!.total, says: totalSaid(view) };
    this.answer(job, rows, nothing || (count?.from === 1 && count.to === count.total && rows.length === count.total), page);
  }

  /** Its rows were there without a count for long enough. (Not where a page was asked for: which one it is only the count tells.) */
  private countless(job: Search): boolean {
    if (job.page !== undefined) return false;
    const { env } = this.loop;
    if (job.uncounted === null) env.after(COUNT_MS, () => this.loop.settle());
    job.uncounted ??= env.now();
    return env.now() - job.uncounted >= COUNT_MS;
  }

  private heard(job: Search): void {
    job.unheard?.stop();
    job.unheard = null;
  }

  /** Its address, as it is said for the first time or (`times`) once more. */
  private address(job: Search, times = 0): string {
    return searchHash(inOtherWords(job.list.slice(SEARCH.length), times)) + ((job.page ?? 1) > 1 ? `/p${job.page}` : '');
  }

  /** Gmail is sent there, from the first page of its inbox and from nowhere else: what the user has up is not taken from them. */
  private set(job: Search, w: Where): void {
    if (w.at === 'reader' || w.at === 'away' || this.loop.late()) return this.answer(job, [], false);
    // (On its way to a further page of the inbox, for the read this one goes before: that would take a second to come.)
    if (w.at === 'none' && (pageOf(this.loop.env.hash()) ?? 1) > 1) return this.loop.env.go('inbox');
    // (A Refresh that is on its way would come to nothing, and ticks would stay in a list that is not on show.)
    if (w.at !== 'list' || this.loop.freshening() || this.ticks.leaving()) return;
    if (w.page !== 1) return this.loop.env.go('inbox');
    this.loop.unlimit();
    this.sent++;
    this.heard(job);
    job.trip = this.behind.go(this.address(job), job, { ms: SEARCH_MS });
    job.unheard = new Unheard(this.loop.env, onlyInbox(job.list.slice(SEARCH.length)), () => this.loop.settle());
  }

  /** The answer is given as soon as there is one. Gmail is on its way back then: what is asked next waits for that. */
  private answer(job: Search, rows: readonly Row[], complete: boolean, page?: FoundPage): void {
    this.heard(job);
    if (job.trip) this.behind.back(job.trip);
    this.loop.over({ type: 'rows', list: job.list, stamp: job.stamp, rows: facts(rows), complete, asked: true, ...(page && { page }) });
  }
}
