/**
 * For random use (randomRun.ts): what the rules may not ask of the product,
 * since the user has just done something with Gmail itself.
 */
import type { View } from '../core/view';
import type { ThreadId } from '../core/types';

/** What the user pressed in Gmail is seen after this long at the latest. */
const SEEN_MS = 200;

/**
 * This mail was up in Gmail's reader (`shows`: as far as the runner knows),
 * and a key of the user's own has taken Gmail from there in this moment
 * (`handAt`). A change to it that is told right then is meant for the email
 * that is up, as the one the user has open always goes first.
 */
export const stillUp = (id: ThreadId, shows: ThreadId | null, now: number, handAt: number): boolean => id === shows && now - handAt <= SEEN_MS;

/**
 * The email the user went to by its address had no row on our screen, and has
 * one now, by a star they gave it in Gmail's reader for one. From here on it
 * is the email being read, and the cursor is on it (Core.takeIn).
 */
export const takenIn = (guest: ThreadId | null, { open, cursor }: Pick<View, 'open' | 'cursor'>): boolean => guest !== null && open === guest && cursor === guest;
