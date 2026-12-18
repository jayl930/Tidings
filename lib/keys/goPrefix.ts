/*
 * Gmail's "go to" shortcuts are g and then a letter: g i the inbox, g d
 * Drafts, g l a label, g s Starred... Our keys came second and took the
 * letter: g d trashed the email under the cursor (in the panel, a whole
 * bundle), and g l opened our label picker over Gmail's "go to label" (live
 * 2026-12-18, Q55). A letter right after a plain g is Gmail's: we leave it.
 */
import { dbg } from '../debug';

/** Gmail waits this long after g for the second key (live: g, 0.5s, i went to the inbox). */
const GO_MS = 1000;
let gAt = -Infinity;
const memo = new WeakMap<KeyboardEvent, boolean>();

function typing(e: KeyboardEvent): boolean {
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement)) continue;
    if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable) return true;
  }
  return false;
}

/** This key is the second half of Gmail's g sequence: none of our shortcuts act on it. */
export function isGoKey(e: KeyboardEvent): boolean {
  if (e.type !== 'keydown') return false;
  const known = memo.get(e);
  if (known !== undefined) return known;
  const go = e.key.length === 1 && e.key !== 'g' && !e.ctrlKey && !e.metaKey && !e.altKey && e.timeStamp - gAt < GO_MS && !typing(e);
  memo.set(e, go);
  if (go) dbg('key', e.key, '→ after g: Gmail’s go-to, left to Gmail');
  return go;
}

/** Watches for g. First of our keydown listeners, so its answer is ready for the rest. */
export function installGoPrefix(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (!e.isTrusted) return;
    isGoKey(e);
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    gAt = e.key === 'g' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e) ? e.timeStamp : -Infinity;
  };
  window.addEventListener('keydown', onKey, true);
  return () => window.removeEventListener('keydown', onKey, true);
}
