/**
 * The caret stays where the user is typing while Gmail is somewhere behind
 * our list (away.ts). Gmail gives the browser's focus to what it opens, and
 * does so with no regard to where it is: a letter typed in its search box,
 * in a message being written or in our own picker would then go nowhere, or
 * be one of Gmail's keys.
 *
 * So a focus that goes from a field someone types in into Gmail's views goes
 * straight back, in the same event, with whatever was selected there: no key
 * comes in between. Not where the user's own hand is behind it: a click, or
 * a key that takes the user out of a field (Tab, Enter, Esc). Such a move is
 * made in the very step that the click or the key is, so that is what tells
 * (`byHand`). What the engine itself presses is nobody's hand.
 *
 * A field that is left for nothing at all (Gmail takes the focus off it
 * before it gives it to something else) counts as left once that step is
 * over.
 *
 * For a step of its own the engine lends the focus to Gmail (an Escape in the
 * filter box of its label menu, press.ts): that is no place anyone types in,
 * and is not followed. (It was: Gmail opened something in that very moment,
 * the focus went "back" into Gmail's hidden filter box, and the next l with it.)
 */
import { gmailColumn } from './column';
import type { Env } from './env';
import { focused, isLent, isOurs, keepFocus } from './press';

/** Someone types in it. */
const isField = (el: HTMLElement | null): boolean => !!el && (el.matches('input, textarea') || el.isContentEditable);

/** The keys that take the user out of a field. */
const LEAVES = new Set(['Tab', 'Enter', 'Escape']);

/** From now on, until the call it returns. */
export function holdCaret(env: Env): () => void {
  const { doc } = env;
  const win = doc.defaultView;
  if (!win) return () => {};
  /** What has the focus, and the call that puts it back there as it was. */
  let at = focused(doc);
  let back = keepFocus(doc);
  let byHand = false;
  let putting = false;
  const note = (): void => {
    at = focused(doc);
    back = keepFocus(doc);
  };
  const hand = (e: Event): void => {
    if (isOurs(e) || (e.type === 'keydown' && !LEAVES.has((e as KeyboardEvent).key))) return;
    byHand = true;
    env.after(0, () => (byHand = false));
  };
  const into = (e: Event): void => {
    if (putting || isLent()) return;
    if (byHand || !isField(at) || !at!.isConnected || !gmailColumn(doc)?.contains(e.target as Node)) return note();
    putting = true;
    back();
    putting = false;
    note();
  };
  const out = (e: Event): void => {
    if (!putting && !isLent() && !(e as FocusEvent).relatedTarget) env.after(0, () => focused(doc) !== at && note());
  };
  // (What is selected in a text written in the page itself is gone with the focus: it is kept as it was last.)
  const text = (): void => {
    if (!putting && at?.isContentEditable && focused(doc) === at) note();
  };
  const heard: Record<string, (e: Event) => void> = { pointerdown: hand, mousedown: hand, mouseup: hand, click: hand, keydown: hand, focusin: into, focusout: out, input: text };
  for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
  doc.addEventListener('selectionchange', text);
  return () => {
    for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
    doc.removeEventListener('selectionchange', text);
  };
}
