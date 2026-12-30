/**
 * The older mail of a bundle, in an inbox of which only the newest part is
 * read (lib/engine/scan.ts says how much). A bundle on screen has the rest of
 * its mail from a search of Gmail's for its label in the inbox: the first page
 * with something new on it when the user comes to it, each further one when
 * they are near the end of what is there. Nothing is asked for a bundle nobody
 * looks at.
 *
 * - What the pages of the inbox have shown of a bundle is the newest of it
 *   without a gap, and so is that with the pages of its search. So how many of
 *   those it still has says on which page the next one stands. (Not mail that
 *   only another search has shown, Home's say: it can stand anywhere.)
 * - Gmail's server can be behind with what it was told, or ahead of it by
 *   what was done elsewhere: the page is chosen SURE rows early, and one with
 *   nothing new on it is followed by the next.
 * - How many more there are Gmail says over each page. That number stays as
 *   the user archives: what they take away were rows we have.
 * - Once the inbox was read again all of it is open again.
 */
import { AHEAD } from './allMail';
import { bundleSearch, type Wish } from './bundleFirst';
import type { Grouping } from './bundles';
import type { FoundPage } from './port';
import type { ThreadId, ViewKey } from './types';

/** So many rows before the first one that is missing the next page may begin at the latest. */
export const SURE = 5;

/** What is known of one bundle. */
interface Known {
  /** Its search has shown these. */
  shown: Set<ThreadId>;
  /** The next page is this one at least. */
  least: number;
  /** So many more there are, or Gmail's word where it does not count them. 0: none. */
  rest: number | string;
  /** The next page is to be asked for. */
  due: boolean;
}

export class Older {
  private known = new Map<ViewKey, Known>();
  /** The search for this one could not be made. */
  private failed: ViewKey | null = null;

  /** `paged`: a page of the inbox has shown it. */
  constructor(
    private settings: () => Grouping,
    private paged: (id: ThreadId) => boolean,
  ) {}

  /** The inbox was read again, or is known in full. */
  forget(): void {
    this.known.clear();
    this.failed = null;
  }

  /** The user goes to a screen: a search that could not be made is made again. */
  come(): void {
    this.failed = null;
  }

  /** How many more the bundle has than its rows, or Gmail's word for it. Null: nobody can say yet. */
  rest(key: ViewKey): number | string | null {
    return this.known.get(key)?.rest ?? null;
  }

  /** The user has come down to the row `i` of so many. True: the next page is asked for. */
  down(key: ViewKey, i: number, rows: number): boolean {
    const k = this.known.get(key);
    if (!k || k.due || k.rest === 0 || this.failed === key || i < rows - AHEAD) return false;
    return (k.due = true);
  }

  /** What Gmail is to be asked for the bundle on screen, which has these rows. `size`: Gmail has so many on a page. Null: nothing. */
  due(key: ViewKey, rows: readonly ThreadId[], size: number, labels: () => readonly string[]): Wish | null {
    const k = this.known.get(key);
    if (this.failed === key || (k && !k.due)) return null;
    const list = bundleSearch(key, this.settings(), labels);
    if (list === null) return null;
    const without = rows.filter((id) => this.paged(id) || k?.shown.has(id)).length;
    return { key, list, page: Math.max(k?.least ?? 1, Math.floor(Math.max(0, without - SURE) / size) + 1) };
  }

  /** Gmail has answered with these (`page`: its numbers over them; none: the search could not be made). `had`: the rows the bundle had, `has`: those it has now. */
  came(key: ViewKey, found: readonly ThreadId[], had: ReadonlySet<ThreadId>, has: number, page?: FoundPage): void {
    if (!page) return void (this.failed = key);
    const shown = new Set([...(this.known.get(key)?.shown ?? []), ...found]);
    const end = !found.length || page.to === page.total;
    const rest = end ? 0 : page.total === null ? page.says : Math.max(1, page.total - has);
    const none = found.every((id) => had.has(id));
    this.known.set(key, { shown, least: none ? page.n + 1 : 1, rest, due: none && !end });
  }
}
