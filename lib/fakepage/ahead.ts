/**
 * How Gmail loads the mail of a list ahead, on the page made for tests (live
 * 2026-12-27, round 24, H1 to H5). It does so for whatever list it has on show,
 * the inbox's pages and a search alike, and for nothing else: from the first
 * row down to the 50th, one request after the other. When each row was there is
 * from one visit to page 3, counted from the moment the list was there; other
 * visits were up to a third quicker or slower.
 *
 * Once the list is left the request under way comes to its end, and nothing is
 * asked for after that. (One more was seen now and then.) What was loaded is
 * thrown away 24 s after the list was left. Not that of the first page of the
 * inbox: that was still there after 100 s.
 *
 * An email that was up in the tab is there for good (`FakePage.loaded`).
 */
import type { ThreadId } from '../core/types';

/** The last row of each request, and when it was there, ms after the list. */
const STEPS: readonly (readonly [row: number, ms: number])[] = [
  [2, 400],
  [5, 890],
  [9, 2640],
  [15, 5250],
  [30, 6670],
  [45, 11170],
  [50, 13630],
];
/** What was loaded is kept so long after its list was left. */
export const KEPT_MS = 24_000;

interface Loaded {
  ids: readonly ThreadId[];
  /** How many of them are there. */
  n: number;
  /** When its list was left. Null: it is on show. */
  left: number | null;
}

export class LoadsAhead {
  on = false;
  private lists: Loaded[] = [];
  private now: Loaded | null = null;
  /** The mail of the inbox's first page. */
  private good = new Set<ThreadId>();

  constructor(private sched: { readonly now: number; after(ms: number, fn: () => void): void }) {}

  /** This list is on show from now on, with these rows. Null: no list is. `first`: it is the first page of the inbox. */
  shows(ids: readonly ThreadId[] | null, first = false): void {
    const { sched } = this;
    if (this.now) this.now.left = sched.now;
    this.lists = this.lists.filter((l) => sched.now - l.left! < KEPT_MS);
    this.now = null;
    if (!this.on || !ids) return;
    const it: Loaded = (this.now = { ids: ids.slice(0, 50), n: 0, left: null });
    // (What it has of the first page it does not ask for again.)
    while (it.n < it.ids.length && this.good.has(it.ids[it.n]!)) it.n++;
    this.lists.push(it);
    const have = it.n;
    let begun = 0;
    const load = (i: number): void => {
      const step = STEPS[i];
      if (!step || (it.left !== null && begun > 0) || this.now !== it) return;
      begun = i + 1;
      // (The request that is under way as the list is left ends all the same.)
      sched.after(step[1] - (STEPS[i - 1]?.[1] ?? 0), () => {
        it.n = Math.max(it.n, Math.min(step[0], it.ids.length));
        if (first) for (const id of it.ids.slice(0, it.n)) this.good.add(id);
        load(i + 1);
      });
    };
    if (have < it.ids.length) load(STEPS.findIndex(([row]) => row > have));
  }

  /** It has this one by now. */
  has(id: ThreadId): boolean {
    return this.good.has(id) || this.lists.some((l) => (l.left === null || this.sched.now - l.left < KEPT_MS) && l.ids.slice(0, l.n).includes(id));
  }
}
