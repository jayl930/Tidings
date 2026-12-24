/**
 * Takes the keys while our screen is up. They are taken before Gmail hears
 * them, and Gmail's own list never gets a key: it is not on show, and
 * whatever a key did there would be done to a row the user cannot see.
 *
 * What each key does, where and why, is the table's to say (keyTable.ts).
 * Here is what holds for every key alike:
 * - Gmail's own views, a text being typed, a menu or a dialog that is
 *   open, a key held with Ctrl, Alt or the command key: not ours.
 * - A key is known by the letter on it, whichever language is being typed.
 * - A key held down goes down again and again. What does its work once is
 *   not done again, and the key stays whose it was when it went down.
 * - What was taken going down is taken going up too, with what it types:
 *   Gmail hears all of a key or nothing of it.
 * - A key the engine presses for Gmail is not the user's: it passes.
 */
import { isOurs } from '../engine/press';
import { entryOf, stops, type Hands, type KeyEntry, type KeyMode } from './keyTable';

export type { Hands, KeyMode } from './keyTable';

/** A key by the letter on it, whichever language is being typed (the Korean ㅓ is j). */
function keyOf(e: KeyboardEvent): string {
  if (e.key.length !== 1) return e.key;
  if (/[a-z]/i.test(e.key)) return e.key.toLowerCase();
  const letter = /^Key([A-Z])$/.exec(e.code);
  return letter && !/[!-~]/.test(e.key) ? letter[1]!.toLowerCase() : e.key;
}

/** Something is being typed, or a menu or a dialog of Gmail's has the keys. */
function elsewhere(doc: Document, e: KeyboardEvent): boolean {
  for (const el of [e.target, doc.activeElement]) {
    const at = el as Element | null;
    if (!at?.closest) continue;
    if (at.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"], [role="textbox"]')) return true;
  }
  return false;
}

/**
 * Takes the keys from now on. `mode`: how things stand at the moment of a
 * key. `hands`: what the keys do their work with. `off`: the options that
 * turn keys off, as the user has them at that moment. Returns the call that
 * gives the keys back.
 */
export function installKeys(doc: Document, mode: () => KeyMode, hands: Hands, off: () => readonly string[] = () => []): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  /** Keys that were taken going down: their going up, and what they type, are taken too. */
  const held = new Set<string>();
  const take = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  /** Whether each entry had something to do when its key last went down. */
  const did = new Map<KeyEntry, boolean>();

  /**
   * What a key does here. True: it is ours, and Gmail does not get it.
   * `shift`: it is pressed with Shift. `again`: it is held down, and this
   * is one more of it.
   */
  const act = (m: KeyMode, key: string, shift: boolean, again: boolean): boolean => {
    const entry = entryOf(m, key, shift, off());
    if (entry) {
      if (!again || entry.repeat) did.set(entry, entry.does(hands) !== false);
      if (did.get(entry) ?? true) return true;
    }
    return stops(m, key);
  };

  const down = (e: KeyboardEvent) => {
    if (isOurs(e)) return;
    const m = mode();
    if (m === 'off' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || elsewhere(doc, e)) return;
    if (!act(m, keyOf(e), e.shiftKey, e.repeat)) return;
    held.add(e.code);
    take(e);
  };
  const after = (e: KeyboardEvent) => {
    if (isOurs(e)) return;
    if (!held.has(e.code)) return;
    if (e.type === 'keyup') held.delete(e.code);
    take(e);
  };
  win.addEventListener('keydown', down, true);
  win.addEventListener('keypress', after, true);
  win.addEventListener('keyup', after, true);
  return () => {
    win.removeEventListener('keydown', down, true);
    win.removeEventListener('keypress', after, true);
    win.removeEventListener('keyup', after, true);
  };
}
