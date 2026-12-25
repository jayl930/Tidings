/**
 * One key by itself: which letter it is, and whether Gmail's list could do
 * something with it. Kept apart from the table (keyTable.ts), which says what
 * each key does: the first script of a tab needs only this (earlyKeys.ts).
 */

/** A key by the letter on it, whichever language is being typed (the Korean ㅓ is j). */
export function keyOf(e: KeyboardEvent): string {
  if (e.key.length !== 1) return e.key;
  if (/[a-z]/i.test(e.key)) return e.key.toLowerCase();
  const letter = /^Key([A-Z])$/.exec(e.code);
  return letter && !/[!-~]/.test(e.key) ? letter[1]!.toLowerCase() : e.key;
}

/** Keys that type something and still go on to Gmail from our list: search, compose, compose in a tab of its own (once our d is turned off), Gmail's help, a page down, and the g of its "go to" keys. */
const KEEP = new Set(['/', 'c', 'd', '?', ' ', 'g']);
/** Keys that type nothing and that Gmail's list acts on. The others (F5, Tab, Shift by itself) are never taken. */
const NAMED = new Set(['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Backspace', 'Delete']);
/** A key Gmail's list could act on. */
export const forList = (key: string): boolean => (key.length === 1 ? !KEEP.has(key) : NAMED.has(key));
