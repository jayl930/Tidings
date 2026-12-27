/**
 * The keys that change mail, while Gmail is at something nobody is known to
 * have asked for (lib/engine/strays.ts): its All Mail comes in the place of our
 * list by itself, and the e that was meant for the row under our cursor would
 * archive whatever Gmail's own cursor is on. That mail nobody chose, and nothing
 * said so (browser tests, December 2026: a star on the wrong mail).
 *
 * Such a key does nothing at all. It is not kept for our list either: the user
 * may have seen what was there by then, and have meant that. They are told, and
 * our list is back at once, as by Escape. Every other key is Gmail's, as beside
 * any view of its own.
 */
import type { ShownKey } from './shownKeys';

/** What Gmail's own keys do something to mail by, or bring up the menu for that. */
const CHANGES = new Set(['e', 'y', 'd', '#', '!', 's', 'm', 'z', 'b', 'v', 'l', '[', ']', '{', '}', '+', '=', '-', '_', '.']);
/** Those that do so only with Shift: mark as read, as unread, add to Tasks. */
const WITH_SHIFT = new Set(['i', 'u', 't']);

export const changesMail = ({ key, shift }: ShownKey): boolean => CHANGES.has(key) || (shift && WITH_SHIFT.has(key));

/** What the user is told. */
export const NOT_DONE = 'Nothing was changed. Gmail had left the inbox by itself.';
