/**
 * Gmail puts the caret in a saved reply draft as soon as an email that has
 * one opens. When our ↓ / ↑ / → (or e / d) opened that email, this took the
 * keys away: the next ↓ only moved the caret in the draft, and reading
 * stopped there (live 2026-12-16).
 *
 * For a short while after we open an email, focus that Gmail moves into an
 * editor in the right split pane goes back to the reader. The draft stays on
 * screen. A click, or any key that is not a reading key (r for a reply, a
 * letter), ends the hold at once, so a click on the draft types as before.
 */
import { splitPane } from '../gmail-dom/reader';

const HOLD_MS = 3000;
/** Keys that only read: they never mean "I want to type in that draft". */
const READ_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'j', 'k', 'Shift']);

let until = 0;
let back: (() => boolean) | null = null;

/** We just opened (or are opening) an email: keep Gmail's draft from taking the keys. */
export function holdReaderFocus(focusReader: () => boolean) {
  until = performance.now() + HOLD_MS;
  back = focusReader;
}

export function readerHeld(): boolean {
  return performance.now() < until;
}

function editable(el: Element): boolean {
  return (el instanceof HTMLElement && el.isContentEditable) || el.matches('input, textarea, [role="textbox"]');
}

export function installReaderHold(): () => void {
  const onFocus = (e: FocusEvent) => {
    if (!readerHeld() || !back) return;
    const t = e.composedPath()[0];
    if (!(t instanceof Element) || !editable(t)) return;
    const pane = splitPane();
    if (!pane || !pane.contains(t)) return;
    const focusReader = back;
    // After Gmail's own focus handling (it places the caret), not inside it.
    setTimeout(() => {
      if (readerHeld() && document.activeElement === t) focusReader();
    }, 0);
  };
  const onPointer = (e: PointerEvent) => {
    if (e.isTrusted) until = 0;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isTrusted && (!READ_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey)) until = 0;
  };
  document.addEventListener('focusin', onFocus, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('keydown', onKey, true);
  return () => {
    until = 0;
    back = null;
    document.removeEventListener('focusin', onFocus, true);
    window.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('keydown', onKey, true);
  };
}
