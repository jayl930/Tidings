/**
 * Which of the lists Gmail was sent to is the one that has come up. A list
 * does not say so itself: it goes by the address it was first seen under
 * (away.ts). That is wrong where Gmail was sent on before the list it was at
 * work on was in: that one can come up under the address of the next.
 *
 * So it was with "View all" (v soon after a click on the bundle). Gmail was on
 * its way to the bundle's search, was sent home and on to the search for the
 * label in one go, and the bundle's list came in the few ms before Gmail heard
 * of the new address. Its two rows passed for all mail of the label: the
 * bundle's mail counted as archived, and "1-2 of 2" stood there for good
 * (e2e/v2-view-all.mjs, 1 run of 12 to 1 of 3, before the last changes to the tab's
 * history as after them). Whether real Gmail shows a list it was sent on from
 * later than that was not seen, nor that it never does.
 *
 * What is gone by, for as long as such a list can still come, and at no other
 * time:
 * - How soon it is there. A search for mail of the inbox takes 0.57s or more,
 *   any other 1.2s or more (search.ts, unheard.ts): what is there well before
 *   that was asked for earlier.
 * - What its rows say. They have to fit the words of the search it is taken
 *   for, and must not all fit those of the one that is still to come. Where they
 *   fit both, or there are none, nobody can tell, and it does not count.
 * What does not count is left on Gmail's page, behind our list. If it was the
 * right one after all, nothing else comes, and Gmail is asked once more
 * (unheard.ts): that costs seconds, and a wrong list was never put right.
 */
import { onlyInbox, testOf } from '../core/home';
import { readFound } from './dom';
import type { Env } from './env';
import { saysEmpty } from './parted';
import { LATER_MS, SOON_MS } from './unheard';

/** No search for mail of the inbox is there sooner than this, and no other one. (With something to spare: 0.57 and 1.2s were measured.) */
export const FASTEST_MS = 400;
export const FASTEST_OTHER_MS = 1_000;

/** The words of a search by its address. Null: it is none. */
export function wordsAt(address: string): string | null {
  const m = /^search\/([^/]*)(?:\/p\d+)?$/.exec(address);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]!.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

/** The same search, however often it was said (`inOtherWords`, in unheard.ts). */
const isSame = (a: string, b: string): boolean => a === b || a === b.replace(/^search\/\(([^/]*)\)$/, 'search/$1') || b === a.replace(/^search\/\(([^/]*)\)$/, 'search/$1');

/** Whether all rows of the list say that this search finds them. Null: they cannot say. */
function fits(view: HTMLElement, address: string): boolean | null {
  const words = wordsAt(address);
  const test = words === null ? null : testOf(words);
  if (!test) return null;
  const says = readFound(view, onlyInbox(words!)).map(({ facts }) => {
    // (Gmail can be set to show no importance markers: a row says nothing of that then.)
    const is = test(facts);
    return is === test({ ...facts, important: !facts.important }) ? is : null;
  });
  return says.includes(false) ? false : says.includes(null) ? null : true;
}

export class Owed {
  /** The lists Gmail was sent on from before they were in, and until when each may still come. */
  private lists: { to: string; until: number }[] = [];

  constructor(private env: Env) {}

  /** Gmail is sent on from `to`, where it was sent at `since`, and its list was not seen. */
  left(to: string, since: number): void {
    const until = since + (onlyInbox(wordsAt(to) ?? '') ? SOON_MS : LATER_MS);
    if (until > this.env.now()) this.lists.push({ to, until });
  }

  /** One of them has come up where it cannot be taken for another. */
  came(): void {
    this.lists.shift();
  }

  /** The address of the list `view`, which has come up under `to`. Gmail was sent there at `since`. Null: it does not tell yet. */
  which(view: HTMLElement, to: string, since: number): string | null {
    const now = this.env.now();
    this.lists = this.lists.filter((l) => l.until > now);
    const due = this.lists.filter((l) => !isSame(l.to, to));
    if (!due.length) return to;
    const words = wordsAt(to);
    let was = due[0]!;
    if (words === null || now - since >= (onlyInbox(words) ? FASTEST_MS : FASTEST_OTHER_MS)) {
      if (!view.querySelector('tr.zA') && !saysEmpty(view)) return null;
      const other = due.find((l) => fits(view, l.to));
      if (!other && fits(view, to) !== false) return to;
      was = other ?? was;
    }
    this.lists.splice(this.lists.indexOf(was), 1);
    return was.to;
  }
}
