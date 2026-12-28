/**
 * A tab that goes a moment after a key of the user's, and the one that comes
 * after it, for tests: loaded anew, left by the browser's Back and come back
 * to by its Forward, closed and opened again, or thrown away by the browser.
 * All the next one has is what stood in the browser's storage at that moment,
 * the tab's own where it is the same tab, and Gmail's mailbox. What Gmail was
 * told by then its server may have heard of or not (lib/app/told.ts).
 */
import type { Facts } from '../core/types';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from './switchWorld';
import { ACCOUNT } from './world';

/**
 * How the tab goes and comes back.
 * - `anew`: F5.
 * - `back`: Back out of Gmail, and Forward. (The page is not kept meanwhile: it holds a lock, lib/app/tabs.ts.)
 * - `closed`: what the browser keeps for the tab alone is gone with it.
 * - `gone`: the page went without its last events, by a crash or for want of memory. The tab loads it again.
 */
export type Way = 'anew' | 'back' | 'closed' | 'gone';

export interface Next extends Omit<SwitchOptions, 'anew' | 'beside'> {
  way?: Way;
  /** Gmail's server never heard of what the tab told Gmail about these: they are as they were. */
  lost?: readonly Facts[];
  /** So long no tab is there, ms. */
  later?: number;
}

/** Its page says whose it is a moment after it begins. */
function begins(mails: readonly Facts[], o: SwitchOptions): SwitchWorld {
  const w = switchWorld(mails, { shares: true, ...o });
  w.sched.after(SECOND_MS + 100, () => w.gmail.signIn(ACCOUNT));
  return w;
}

/** A tab, alone in a browser with `mails`. */
export const firstTab = (mails: readonly Facts[], o: SwitchOptions = {}): SwitchWorld => begins(mails.map((f) => ({ ...f })), o);

/** One more tab of that browser, which stays: the mailbox is the same. */
export const besideIt = (w: SwitchWorld, o: SwitchOptions = {}): SwitchWorld => begins([], { beside: w, ...o });

/** All that stands in it. */
const allOf = (s: Storage): Map<string, string> => new Map(Array.from({ length: s.length }, (_, i) => s.key(i)!).map((key) => [key, s.getItem(key)!]));

/** The page is there no more. No page of a browser's is told to clear up first, as `dispose` does: whatever that writes was never written. */
function ends(w: SwitchWorld): void {
  const site = w.gmail.doc.defaultView!.localStorage;
  const kept = allOf(site);
  const notes = [w.site, w.own].map((of) => [of, new Map(of)] as const);
  w.dispose();
  for (const key of allOf(site).keys()) if (!kept.has(key)) site.removeItem(key);
  for (const [key, value] of kept) if (site.getItem(key) !== value) site.setItem(key, value);
  for (const [of, was] of notes) {
    of.clear();
    for (const [key, value] of was) of.set(key, value);
  }
}

/** That tab goes, and the next one begins in its place. */
export function nextTab(was: SwitchWorld, { way = 'anew', lost = [], later = 0, ...o }: Next = {}): SwitchWorld {
  // (The last a page hears is that it is out of sight.)
  if (way !== 'gone') was.sight(false);
  ends(was);
  if (later) was.sched.advance(later);
  const { box } = was.gmail;
  for (const f of lost) if (box.has(f.id)) Object.assign(box.get(f.id)!, structuredClone(f));
  return begins([], { ...(way === 'closed' ? { beside: was } : { anew: was }), ...o });
}
