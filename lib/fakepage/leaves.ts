/**
 * A tab that goes a moment after a key of the user's, and the one that comes
 * after it, for tests: loaded anew, closed and opened again, left by the
 * browser's Back and come back to, or thrown away by the browser. All the next
 * one has is what stood in the browser's storage at that moment, the tab's own
 * where it is the same tab, and Gmail's mailbox. What Gmail was told by then
 * its server may have heard of or not (lib/app/told.ts).
 */
import type { Facts } from '../core/types';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from './switchWorld';
import { ACCOUNT } from './world';

/** How the tab goes and comes back. `anew`: F5, or Back out of Gmail and Forward. `closed`: the tab's own storage is gone with it. */
export type Way = 'anew' | 'closed';

export interface Next extends Omit<SwitchOptions, 'anew' | 'beside'> {
  way?: Way;
  /** Gmail's server never heard of what the tab told Gmail about these: they are as they were. */
  lost?: readonly Facts[];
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

/** That tab goes, and the next one begins in its place. */
export function nextTab(was: SwitchWorld, { way = 'anew', lost = [], ...o }: Next = {}): SwitchWorld {
  was.dispose();
  const { box } = was.gmail;
  for (const f of lost) if (box.has(f.id)) Object.assign(box.get(f.id)!, structuredClone(f));
  return begins([], { ...(way === 'anew' ? { anew: was } : { beside: was }), ...o });
}
