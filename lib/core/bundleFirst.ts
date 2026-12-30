/**
 * A bundle the user goes to in the first seconds of a tab, before the inbox
 * was read through. The panel lists it by the note of the last time
 * (lastInbox.ts), but its rows came with Gmail's further pages: 3.0 to 3.1s
 * after the click, 2s after Home's would have been there (live 2026-12-26,
 * round 22). It is what the user waits for, so it goes before everything that
 * nobody has asked for: Gmail searches the inbox for its label, and has all
 * rows of that after 0.57 to 0.78s (live 2026-12-25, round 18). The rest of
 * the inbox is read after it.
 *
 * - Only where mail of it is missing: the panel counts more of it than there
 *   are rows, or there is no row at all. Mostly all of it is on Gmail's first
 *   page.
 * - Once for each bundle, where it brought some of it. What the search leaves
 *   out (a label that was put on a moment ago, a bundle of more than one page)
 *   comes with the inbox, as ever.
 * - Where it brought nothing, the inbox has its turn, and is as good a way to
 *   that mail. Should that not be read to its end, the search is due again after
 *   it, and so on: a bundle that is said to have mail is not given up while it is
 *   on screen. (Live 2026-12-27, round 24, C1: a list that stayed empty for the
 *   13s it was looked at. Its search had come to nothing after 8s.)
 * - Until the rows are there our list is empty under the bundle's name, as it
 *   was before, and does not say that there is no mail (List.say).
 * - The first of Gmail's pages shows what it has of the bundle at once. The
 *   rows of the search come in below those: they are older.
 */
import { queryFor } from './allMail';
import type { Grouping } from './bundles';
import { labelOf, NO_LABEL, searchOf, type ListKey, type ViewKey } from './types';

/** What Gmail is asked for a bundle. */
export interface Wish {
  key: ViewKey;
  list: ListKey;
  /** This page of it (older.ts). Left out: the first, and Gmail's numbers over it are not asked for. */
  page?: number;
}

/** The search that finds a bundle's mail in the inbox. `labels`: all that are known of. Null: that screen is no bundle. */
export function bundleSearch(key: ViewKey, settings: Grouping, labels: () => readonly string[]): ListKey | null {
  const label = labelOf(key);
  if (label === null) return key === NO_LABEL ? searchOf('in:inbox has:nouserlabels') : null;
  return searchOf(`in:inbox ${queryFor(under(label, settings, labels))}`);
}

/** The labels it is made of: where it is one for a top-level label, those below it too, for a search for a label finds nothing of them. */
export function under(label: string, { nested, hidden }: Grouping, labels: () => readonly string[]): string[] {
  if (nested !== 'parent') return [label];
  return [label, ...[...new Set(labels())].filter((l) => l.startsWith(label + '/') && !hidden.includes(l)).sort()];
}

export class BundleFirst {
  /** Those Gmail was asked for already. */
  private asked = new Set<ViewKey>();
  /** Those of them of which it showed nothing: they are due again once the inbox had its turn. */
  private vain = new Set<ViewKey>();

  constructor(private settings: () => Grouping) {}

  /** The bundle `key` is on screen with `rows` rows, and the panel counts `total` in it. `labels`: all that are known of. Null: nothing is to be asked for it. */
  due(key: ViewKey, rows: number, total: number, labels: () => readonly string[]): Wish | null {
    if (this.asked.has(key) || rows >= Math.max(1, total)) return null;
    const list = bundleSearch(key, this.settings(), labels);
    return list === null ? null : { key, list };
  }

  /** Gmail has answered. `some`: with mail of that bundle. */
  came({ key }: Wish, some: boolean): void {
    this.asked.add(key);
    if (some) this.vain.delete(key);
    else this.vain.add(key);
  }

  /** The inbox had its turn. */
  again(): void {
    for (const key of this.vain) this.asked.delete(key);
    this.vain.clear();
  }
}
