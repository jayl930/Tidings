/**
 * What an earlier version of Tidings left in this browser. It had a second
 * structure beside this one, and an option to use it. Both are gone, and so is
 * what they kept.
 */
import type { Env } from '../engine/env';
import type { Kept } from './item';

/** Copies of mail (senders, subjects, first words), by their names before the account. They would stay for good, with mail in them that was deleted long ago. */
export const LEFT = ['local:rowcopies:', 'local:homecopies:', 'local:homecount:'] as const;
/** So long after the tab knows whose mail it is, ms: they can be large, and the first seconds are for the mail. */
export const LATER_MS = 20_000;
/** The option "Use the earlier version". */
export const EARLIER = 'local:earlierVersion';
/** What was noted for it in the storage of Gmail's site. (Other notes of that version are still in use there: firstLook.ts, lastHome.ts, atHand.ts. The storage of the tab itself has a word under this name, too, and is not touched: flag.ts.) */
export const SITE_LEFT = ['tidings-v2'] as const;

const empty = (kept: Kept, key: string): void => kept.read(key, (value) => void (value !== null && value !== undefined && kept.write(key, null, () => {})));

/** The copies are emptied. Returns the call that stops it. */
export function emptyLeftovers(env: Pick<Env, 'after'>, kept: Kept, account: string): () => void {
  return env.after(LATER_MS, () => {
    for (const name of LEFT) empty(kept, name + account);
  });
}

/** Whoever had asked for the earlier version did so in vain from now on: nothing goes by that any more, and nothing of it stays. `site`: the storage of Gmail's site, as a call, because reaching for a blocked one throws. */
export function forgetEarlier(kept: Kept, site: () => Pick<Storage, 'removeItem'>): void {
  empty(kept, EARLIER);
  try {
    for (const name of SITE_LEFT) site().removeItem(name);
  } catch {
    // Storage is blocked in this tab: nothing is in it.
  }
}
