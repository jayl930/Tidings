/**
 * A search of Gmail's, made behind our list: what it finds is read, and
 * Gmail is back on its inbox (away.ts sends it there and back). It is for
 * mail that is not in the inbox any more and still has a place on our
 * screen, and for nothing the user typed. The first page of what it finds
 * is read, no more.
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - Sent to '#search/<words>' Gmail shows the list 1.21-1.32s later, the
 *   first one after a load 1.4-2.3s, and is back on its inbox 0.1s after it
 *   was sent back.
 * - Which list it is does not stand in it: it is the one that came on show
 *   under that address. It is made anew every time, and thrown away once
 *   it is left.
 * - Its rows are right as soon as it is there, as of that moment. Its count
 *   can come a moment later, and be behind.
 * - That it found nothing it says in a cell of its own (td.TC). Under rows the
 *   same cell says that Trash or Spam has more that matches (2026-12-08).
 * - Gmail writes the words into its search box: searchBox.ts sees to that.
 */
import { SEARCH, type ListKey } from '../core/types';
import type { Ticks } from './act/ticks';
import type { Away, Trip } from './away';
import { copyFrame, type Frame } from './copy';
import { isList, pagerOf, readFound, type Row, type Where } from './dom';
import { facts, type Found } from './inbox';
import type { Turn, Upkeep } from './loop';
import { SearchBox } from './searchBox';

/** How long the list of a search gets to come before the search counts as one that could not be made. */
export const SEARCH_MS = 8_000;

/** A search that was asked for, and how far it is. */
export interface Search {
  type: 'search';
  list: ListKey;
  stamp: number;
  /** Gmail on its way there. None before it was sent. */
  trip: Trip | null;
  /** Something else is waited for: it ends as soon as it can. */
  hurried: boolean;
}

/** The address of a search, with its words as Gmail writes them there. */
export const searchHash = (words: string): string => 'search/' + encodeURIComponent(words).replace(/%20/g, '+');

export class Searches {
  private box: SearchBox;
  /** The frame of a list of our own, made after the first list a search found something for: an inbox with nothing in it has none to go by. */
  frame: Frame | null = null;

  constructor(
    private loop: Turn & Pick<Upkeep, 'freshening'>,
    private inbox: Found,
    private ticks: Pick<Ticks, 'leaving'>,
    private behind: Away,
  ) {
    this.box = new SearchBox(loop.env, () => loop.settle());
  }

  stop(): void {
    this.box.stop();
  }

  begin(list: ListKey, stamp: number): Search {
    return { type: 'search', list, stamp, trip: null, hurried: false };
  }

  /** Gmail's search box is held from the moment Gmail is sent to a search until it is back, or the user has it somewhere else. */
  tend(w: Where): void {
    if (w.at === 'away') this.box.drop();
    else if (w.at !== 'behind') this.box.release();
  }

  /** The search is taken one step further, as things stand at this look. */
  step(job: Search, w: Where): void {
    const { trip } = job;
    // (Whoever comes into Gmail's own search box is about to search: ours is out of the way before they have typed much.)
    if (job.hurried || this.box.isBusy()) return this.answer(job, [], false);
    if (!trip) return this.set(job, w);
    // Nothing came, or the user has taken Gmail somewhere else.
    if (trip.late || trip.left || trip.over) return this.answer(job, [], false);
    const { view } = trip;
    if (!view || !isList(view)) return;
    const rows = readFound(view);
    const count = pagerOf(view);
    const nothing = !rows.length && [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim());
    if (!nothing && (!rows.length || !count)) return;
    this.inbox.found(rows);
    this.frame ??= copyFrame(view);
    this.answer(job, rows, nothing || (count!.from === 1 && count!.to === count!.total && rows.length === count!.total));
  }

  /** Gmail is sent there, from the first page of its inbox and from nowhere else: what the user has up is not taken from them. */
  private set(job: Search, w: Where): void {
    if (w.at === 'reader' || w.at === 'away' || this.loop.late()) return this.answer(job, [], false);
    // (A Refresh that is on its way would come to nothing, and ticks would stay in a list that is not on show.)
    if (w.at !== 'list' || this.loop.freshening() || this.ticks.leaving()) return;
    if (w.page !== 1) return this.loop.env.go('inbox');
    this.loop.unlimit();
    this.box.hold();
    job.trip = this.behind.go(searchHash(job.list.slice(SEARCH.length)), job, { ms: SEARCH_MS });
  }

  /** The answer is given as soon as there is one. Gmail is on its way back then: what is asked next waits for that. */
  private answer(job: Search, rows: readonly Row[], complete: boolean): void {
    if (job.trip) this.behind.back(job.trip);
    this.loop.over({ type: 'rows', list: job.list, stamp: job.stamp, rows: facts(rows), complete, asked: true });
  }
}
