/**
 * An inbox that Gmail splits (parted.ts), read through the search that has
 * all of it: page after page behind our list, in one trip there and back
 * (away.ts). What each page has is said as it comes. scan.ts says when, and
 * gives the answer.
 *
 * What it can tell. While the pages are read mail may come in or go out.
 * Mail coming in pushes rows down: one is read twice, never missed. Mail
 * going out pulls rows up, from a page not read yet into one that was: such
 * a row is missed. So the first page is read once more at the end, and the
 * pages are the whole inbox only where that one is as it was, Gmail counts
 * as many as before, and there are as many conversations as the last row's
 * number says. Else they are gone through again. Where Gmail does not count
 * ("of many") nothing tells that something went out meanwhile. Then mail
 * that was known to be in the inbox and was not found is only taken for
 * gone when it was not found twice.
 *
 * What it goes by:
 * - The search in:inbox works for every kind of inbox and has the
 *   conversations of all its tabs and sections, newest first; its further
 *   pages are '/p2' and so on (real Gmail, 2026-12-20).
 * - A search's list comes 1.2-2.3s after its address, its rows right as of
 *   that moment. Its count can come later, and be behind (2026-12-23).
 * - Not looked up: whether a further page is a view of its own, as that of
 *   the inbox is. So a page is known by the number of its first row. Nor
 *   what a page after the last one shows: "nothing found" is taken for the
 *   end, and anything else for a read that could not tell.
 */
import { INBOX, type ThreadId } from '../core/types';
import type { Answers } from './answers';
import type { Away, Trip } from './away';
import { isList, pagerOf, readRows, systemNames, type Pager, type Row } from './dom';
import { DOUBT_MS, facts, ids, type Parts, type Steady } from './inbox';
import type { Loop } from './loop';
import { searchHash, SEARCH_MS } from './search';

/** The search that has all mail of the inbox. */
export const ALL_HASH = searchHash('in:inbox');
/** A longer inbox is not gone through to its end: it counts as not read in full. */
export const MAX_SWEPT = 20;
/** How often the pages are gone through, before it is left at that. */
const MAX_ROUNDS = 3;

/** A page of that search. `pager`: none where nothing is on it. */
export interface Swept {
  rows: Row[];
  pager: Pager | null;
}

/** The page after row number `to`, once Gmail has it on show. */
export function sweptPage(trip: Trip, to: number, inbox: Steady): Swept | null {
  const { view } = trip;
  if (!view || !isList(view)) return null;
  const rows = inbox.steady(readRows(view, systemNames(view.ownerDocument)));
  const pager = pagerOf(view);
  if (rows.length) return pager?.from === to + 1 ? { rows, pager } : null;
  return [...view.querySelectorAll('td.TC')].some((td) => !!td.textContent?.trim()) ? { rows, pager: null } : null;
}

/** One such read, on its way. */
export interface Sweep {
  readonly trip: Trip;
  readonly stamp: number;
  /** No more than the first page is asked for. */
  readonly only: boolean;
  /** The page that is waited for (from 1). */
  n: number;
  /** The first page is waited for once more: is it as it was? Since when it is there and Gmail counts otherwise. */
  checking: boolean;
  since: number | null;
  /** The number of the last row read. */
  to: number;
  /** The first page as it was read, and Gmail's count then. */
  first: { ids: ThreadId[]; total: number | null } | null;
  /** Every conversation found, newest first. */
  rows: Map<ThreadId, Row>;
  /** Those of the round before, and how many rounds there were. */
  before: ReadonlySet<ThreadId> | null;
  rounds: number;
}

/** How it came out. `left`: the user has taken Gmail somewhere else. `late`: a page did not come. */
export type Outcome = 'going' | 'whole' | 'part' | 'late' | 'left' | 'capped';

export class Sweeps {
  constructor(
    private loop: Loop,
    private inbox: Parts,
    private answers: Pick<Answers, 'witness'>,
    private behind: Away,
  ) {}

  /** The user is in Gmail's search box: a search of ours would write over what they type. */
  isKept(): boolean {
    return this.behind.box.isBusy();
  }

  /** Gmail is sent there from its list. Its rows are as of `stamp`. */
  begin(whose: object, stamp: number, only = false): Sweep {
    return { trip: this.behind.go(ALL_HASH, whose, { ms: SEARCH_MS }), stamp, only, n: 1, checking: false, since: null, to: 0, first: null, rows: new Map(), before: null, rounds: 1 };
  }

  /** Gmail can come back. */
  end(s: Sweep): void {
    this.behind.back(s.trip);
  }

  /** One step further, as things stand at this look. */
  step(s: Sweep): Outcome {
    if (s.trip.over || s.trip.left) return 'left';
    const page = sweptPage(s.trip, s.checking ? 0 : s.to, this.inbox);
    // (With the page after the last one still on show nothing can be said of the first.)
    if (!page || (s.checking && !page.rows.length)) return s.trip.late ? 'late' : 'going';
    return s.checking ? this.checked(s, page) : this.onPage(s, page);
  }

  private onPage(s: Sweep, { rows, pager }: Swept): Outcome {
    this.tell(s, rows, s.n === 1 ? pager?.total : null);
    for (const r of rows) s.rows.set(r.id, r);
    s.first ??= { ids: ids(rows), total: pager?.total ?? null };
    if (pager) s.to = pager.to;
    // A page with fewer rows than the first is the last. After a full one Gmail's count says whether more follow:
    // the larger of the two it gave, for one may be an old one. Where there is none, the next page does.
    const total = Math.max(pager?.total ?? 0, s.first.total ?? 0);
    if (rows.length && rows.length >= s.first.ids.length && (!total || s.to < total)) {
      if (s.only) return 'part';
      if (s.n >= MAX_SWEPT) return 'capped';
      return this.toPage(s, s.n + 1);
    }
    if (s.n === 1) return this.whole(s, pager?.total ?? 0);
    s.checking = true;
    s.since = null;
    this.behind.further(s.trip, ALL_HASH, SEARCH_MS);
    return 'going';
  }

  /** The first page once more. */
  private checked(s: Sweep, { rows, pager }: Swept): Outcome {
    const total = pager!.total;
    const first = s.first!;
    const still = rows.length === first.ids.length && rows.every((r, i) => r.id === first.ids[i]);
    // (Its count can be the one of before for a moment.)
    if (still && total !== first.total && this.loop.env.now() - (s.since ??= this.loop.env.now()) < DOUBT_MS) return 'going';
    this.tell(s, rows);
    if (still && total === first.total && s.rows.size === s.to) {
      const agree = !!s.before && s.before.size === s.rows.size && [...s.before].every((id) => s.rows.has(id));
      if (total !== null || agree || !this.inbox.misses(s.rows)) return this.whole(s, total);
    }
    const before = new Set(s.rows.keys());
    s.rows = new Map(rows.map((r) => [r.id, r]));
    s.to = pager!.to;
    // It fits on one page by now: that page is all of it.
    if (total === s.to) return this.whole(s, total);
    if (s.rounds >= MAX_ROUNDS) return 'part';
    s.rounds++;
    s.before = before;
    s.first = { ids: ids(rows), total };
    s.checking = false;
    return this.toPage(s, 2);
  }

  private toPage(s: Sweep, n: number): Outcome {
    s.n = n;
    this.behind.further(s.trip, `${ALL_HASH}/p${n}`, SEARCH_MS);
    return 'going';
  }

  private whole(s: Sweep, total: number | null): Outcome {
    if (s.rows.size !== s.to) return 'part';
    this.inbox.counted(s.rows.size, total);
    return 'whole';
  }

  /** What a page has goes to the screen as it comes: a part of the inbox, in the inbox's order. `total`: Gmail counts so many in all over the first. */
  private tell(s: Sweep, rows: readonly Row[], total?: number | null): void {
    this.inbox.swept(rows);
    // (They say how their conversations are, as rows of Gmail's own list do: what Gmail was told before is settled by that.)
    this.answers.witness({ news: rows, gone: [] });
    if (rows.length) this.loop.say({ type: 'rows', list: INBOX, stamp: s.stamp, rows: facts(rows), complete: false, asked: false, ...(total != null && { of: { of: total } }) });
  }
}
