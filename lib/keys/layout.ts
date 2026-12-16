/**
 * Our shortcut letters (l, e, d, v, j, k) by the key pressed, not by the
 * letter it types. With Korean (or any non-Latin) input on, the l key gives
 * e.key 'ㅣ': none of our keys matched, so l did nothing in the list and, on
 * an open email, Gmail's own label menu came up instead of our picker (Jay
 * 2026-12-16). Gmail reads the key code and works in any layout; now ours
 * does too.
 *
 * Installed before every other key listener of ours: on a keydown outside a
 * text field whose letter is not Latin, e.key reads as the Latin letter of
 * the key (e.code KeyL -> 'l', with Shift 'L'). Text typed into a field is
 * left alone.
 */
import { picker } from './labelPicker';

const LATIN = /^[\x20-\x7e]$/;

function inField(e: Event): boolean {
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement)) continue;
    if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable) return true;
  }
  return false;
}

/** The Latin letter of a key typed in another layout, or null. */
export function latinKey(e: KeyboardEvent): string | null {
  if (e.key.length !== 1 || LATIN.test(e.key) || e.isComposing) return null;
  const m = /^Key([A-Z])$/.exec(e.code);
  const c = m?.[1];
  if (!c) return null;
  return e.shiftKey ? c : c.toLowerCase();
}

export function installLatinKeys(): () => void {
  const onKey = (e: KeyboardEvent) => {
    // While the label picker is open, a letter typed is a search for a label.
    if (picker.peek() || inField(e)) return;
    const k = latinKey(e);
    if (k) Object.defineProperty(e, 'key', { value: k, configurable: true });
  };
  const types = ['keydown', 'keypress', 'keyup'] as const;
  for (const t of types) window.addEventListener(t, onKey, true);
  return () => {
    for (const t of types) window.removeEventListener(t, onKey, true);
  };
}
