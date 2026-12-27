/**
 * What the structure in use keeps of mail for itself, and nobody else needs:
 * copies of the rows of its lists as they are drawn (senders, subjects, first
 * words), so that its first lists after a reload are there at once, and how
 * many are on its Home (lib/persist.ts). It writes them anew as the mail
 * changes. In a browser that has gone over to the new structure nobody does:
 * they would stay for good, with mail in them that was deleted long ago. So
 * they are emptied there, once this tab has begun and nobody waits for it.
 *
 * Whoever goes back to the structure before finds none, as in a new browser:
 * its lists come from Gmail the first time, and it keeps copies of them again.
 *
 * Only where the browser runs the new one: a single tab switched to it, to
 * try it, leaves alone what the other tabs go by.
 */
import type { Env } from '../engine/env';
import { tabMode, WITHOUT_WORD } from './flag';
import type { Kept } from './item';

/** The names they are kept under, before the account. */
export const LEFT = ['local:rowcopies:', 'local:homecopies:', 'local:homecount:'] as const;
/** So long after the tab knows whose mail it is, ms: they can be large, and the first seconds are for the mail. */
export const LATER_MS = 20_000;

/** `site`: the storage of Gmail's site, where it is noted which structure this browser runs. Returns the call that stops it. */
export function emptyLeftovers(env: Pick<Env, 'after'>, kept: Kept, account: string, site: () => Pick<Storage, 'getItem'> | null | undefined, without: 'old' | 'new' = WITHOUT_WORD): () => void {
  return env.after(LATER_MS, () => {
    if (tabMode(() => null, site, without) !== 'new') return;
    for (const name of LEFT) kept.read(name + account, (value) => void (value !== null && value !== undefined && kept.write(name + account, null, () => {})));
  });
}
