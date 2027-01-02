/**
 * The caret stays where the user is typing: while Gmail is somewhere behind
 * our list (away.ts), and at all times where a row of its list that nobody
 * sees would get it (hiddenRow.ts). Gmail gives the browser's focus to what it opens, and
 * does so with no regard to where it is: a letter typed in its search box,
 * in a message being written or in our own picker would then go nowhere, or
 * be one of Gmail's keys.
 *
 * So a focus that goes from a field someone types in into Gmail's views, or
 * to such a row, goes straight back, in the same event, with whatever was selected there: no key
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
 *
 * Gmail does not hear of a focus that goes straight back: neither that the
 * field lost it nor that it has it again. As its search box gets the focus
 * its suggestions may open, and nobody came into it. (Both or neither: one
 * who hears only the first of the two takes the field for left.)
 *
 * And the other way round: with a message open in a window of its own, Gmail
 * gives the focus to who it goes to as it comes to a search (live 2027-01-01).
 * Someone who goes through our list would have their next j in there. So while
 * Gmail is behind our list, a window that was there before and is not where the
 * user pressed last does not get it either. One that was asked for is new, and
 * gets it: it is theirs until they press somewhere else.
 *
 * What Gmail had opened can become the user's own: the email is asked for,
 * and stays on show. Then what Gmail gave the focus to has it, as with any
 * email that is opened: the arrow keys scroll it.
 */
import { gmailColumn } from './column';
import { inMessage, messageAt } from './compose';
import { outside } from './dom';
import type { Env } from './env';
import { focused, isLent, isOurs, keepFocus } from './press';

/** Someone types in it. */
const isField = (el: HTMLElement | null): boolean => !!el && (el.matches('input, textarea') || el.isContentEditable);

/** The keys that take the user out of a field. */
const LEAVES = new Set(['Tab', 'Enter', 'Escape']);

/**
 * From now on, until the call it returns. `own`: what Gmail has opened
 * meanwhile is the user's by now, and gets the focus. `shut`: where the
 * caret does not go (left out: Gmail's views, all of them, and a message
 * the user is not at).
 */
export function holdCaret(env: Env, only?: (to: Node | null) => boolean): (own?: boolean) => void {
  const { doc } = env;
  const shut = only ?? ((to: Node | null) => !!gmailColumn(doc)?.contains(to));
  const win = doc.defaultView;
  if (!win) return () => {};
  /** What has the focus, and the call that puts it back there as it was. */
  let at = focused(doc);
  let back = keepFocus(doc);
  let byHand = false;
  let putting = false;
  /** Gives the focus to what Gmail gave it to last, by itself, whether or not it was left there. */
  let given: (() => void) | null = null;
  /** Gmail did not hear that the field lost the focus, for it goes back there in this step. */
  let unheard = false;
  /** The windows with a message that were there before, or have had the focus since, and the one the user is at. */
  const known = new Set<Element>(only ? [] : outside(doc, '[role="dialog"]'));
  let theirs: Element | null = null;
  const windowOf = (to: EventTarget | null): Element | null => (!only && inMessage(to as Element | null) ? messageAt(to as Element | null) : null);
  const note = (): void => {
    at = focused(doc);
    back = keepFocus(doc);
  };
  const hand = (e: Event): void => {
    if (!isOurs(e)) theirs = messageAt(e.target as Element | null);
    if (isOurs(e) || (e.type === 'keydown' && !LEAVES.has((e as KeyboardEvent).key))) return;
    byHand = true;
    env.after(0, () => (byHand = false));
  };
  /** A focus that goes there goes straight back. */
  const goesBack = (to: EventTarget | null): boolean => {
    if (byHand) return false;
    if (isField(at) && at!.isConnected && shut(to as Node | null)) return true;
    const message = windowOf(to);
    return !!message && message !== theirs && known.has(message) && !message.contains(at);
  };
  const hush = (e: Event): void => {
    if (putting && unheard) e.stopImmediatePropagation();
  };
  const into = (e: Event): void => {
    if (putting) return hush(e);
    if (isLent()) return;
    if (!byHand && shut(e.target as Node)) given = keepFocus(doc);
    if (goesBack(e.target)) {
      putting = true;
      back();
      putting = false;
    } else {
      const message = windowOf(e.target);
      if (message) known.add((theirs = message));
    }
    unheard = false;
    note();
  };
  const out = (e: Event): void => {
    if (putting || isLent()) return;
    const to = (e as FocusEvent).relatedTarget;
    if (!to) return void env.after(0, () => focused(doc) !== at && note());
    unheard = goesBack(to);
    if (unheard) e.stopImmediatePropagation();
  };
  // (What is selected in a text written in the page itself is gone with the focus: it is kept as it was last.)
  const text = (): void => {
    if (!putting && at?.isContentEditable && focused(doc) === at) note();
  };
  const heard: Record<string, (e: Event) => void> = { pointerdown: hand, mousedown: hand, mouseup: hand, click: hand, keydown: hand, blur: out, focusout: out, focus: hush, focusin: into, input: text };
  for (const [type, fn] of Object.entries(heard)) win.addEventListener(type, fn, true);
  doc.addEventListener('selectionchange', text);
  return (own) => {
    for (const [type, fn] of Object.entries(heard)) win.removeEventListener(type, fn, true);
    doc.removeEventListener('selectionchange', text);
    if (own) given?.();
  };
}
