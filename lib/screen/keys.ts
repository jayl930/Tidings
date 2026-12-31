/**
 * Takes the keys while our screen is up. They are taken before Gmail hears
 * them, and Gmail's own list never gets a key: it is not on show, and
 * whatever a key did there would be done to a row the user cannot see.
 *
 * What each key does, where and why, is the table's to say (keyTable.ts).
 * Here is what holds for every key alike:
 * - Gmail's own views, a text being typed, a menu or a dialog that is
 *   open, a key held with Ctrl, Alt or the command key: not ours. (What of
 *   Gmail's has the keys to itself: lib/engine/popups.ts.)
 * - A window of Gmail's that stands over the page (its help, a question) has
 *   the keys until it is gone, wherever the browser's focus is. No key does
 *   anything of ours then. But for Escape, one that Gmail's own list could
 *   act on is nobody's while that list is out of sight: which of its rows
 *   its cursor is on, the user cannot see.
 * - A letter right after a plain g is Gmail's "go to", and never one of ours
 *   (goTo.ts). A letter right after a * says which rows are ticked
 *   (select.ts).
 * - A key is known by the letter on it, whichever language is being typed.
 * - A key held down goes down again and again. What does its work once is
 *   not done again, and the key stays whose it was when it went down.
 * - What was taken going down is taken going up too, with what it types:
 *   Gmail hears all of a key or nothing of it.
 * - Tab goes to the buttons of our panel and our header as to any other of
 *   the page. Enter and the space bar press the one it is on: the browser
 *   does that by itself, and here is only seen to it that neither Gmail nor
 *   the table hears of it. It is pressed once, however long the key is held
 *   down. A key that does something else of ours takes the focus off the
 *   button: Enter is the list's again then.
 * - A key the engine presses for Gmail is not the user's: it passes.
 * - A key of ours that fails halfway is ours all the same: Gmail does not
 *   get what is left of it.
 */
import { HOST_ID, PANEL_ID } from '../engine/column';
import { popupUp, typing, windowUp } from '../engine/popups';
import { isOurs } from '../engine/press';
import { GoTo } from './goTo';
import { keyOf } from './key';
import { entryOf, escapes, goesFrom, goesOn, stops, ticksRows, type Hands, type KeyEntry, type KeyMode } from './keyTable';
import { Select } from './select';
import type { ShownKey } from './shownKeys';

export type { Hands, KeyMode } from './keyTable';

/**
 * The button of our panel or our header that the browser's focus is on.
 * None while the menu or the sheet of keys is open: Enter is about those
 * then (the focus stays on the three dots that opened them).
 */
function buttonOf(m: KeyMode, e: KeyboardEvent): HTMLElement | null {
  if (m === 'menu' || m === 'sheet') return null;
  const at = e.composedPath()[0] as Element | undefined;
  const root = at?.getRootNode?.() as Partial<ShadowRoot> | undefined;
  return root?.host?.closest(`#${PANEL_ID}, #${HOST_ID}`) ? at!.closest('button') : null;
}

/**
 * Takes the keys from now on. `mode`: how things stand at the moment of a
 * key. `hands`: what the keys do their work with. `off`: the options that
 * turn keys off, as the user has them at that moment. `keep`: the
 * key is kept for an email that is seen and not known yet (shownKeys.ts), or
 * that is not up yet and is to be answered (replyKeys.ts).
 * Returns the call that gives the keys back.
 */
export function installKeys(doc: Document, mode: () => KeyMode, hands: Hands, off: () => readonly string[] = () => [], keep: (k: ShownKey, e: KeyboardEvent, m: KeyMode) => boolean = () => false): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  /**
   * Keys that were taken going down: their going up, and what they type,
   * are taken too. True: the key was for a button, and what the browser
   * does with it (it presses the button) is let be.
   */
  const held = new Map<string, boolean>();
  const take = (e: KeyboardEvent, button: boolean) => {
    held.set(e.code, button);
    if (!button || e.repeat) e.preventDefault();
    e.stopImmediatePropagation();
  };
  /** Whether each entry had something to do when its key last went down. */
  const did = new Map<KeyEntry, boolean>();
  const goTo = new GoTo();
  const select = new Select();
  /** The key that came right after a g, while it is held down, and whether it was kept from Gmail. */
  let second: { code: string; ours: boolean } | null = null;

  /**
   * What a key does here. True: it is ours, and Gmail does not get it.
   * (`again`: it is held down, and this is one more of it.)
   */
  const act = (m: KeyMode, key: string, e: KeyboardEvent): boolean => {
    const { shiftKey: shift, repeat: again } = e;
    if (!again && keep({ key, shift }, e, m)) return true;
    const entry = entryOf(m, key, shift, off());
    if (entry) {
      if (!again || entry.repeat) did.set(entry, entry.does(hands, again) !== false);
      if (did.get(entry) ?? true) return true;
    }
    return stops(m, key);
  };

  const down = (e: KeyboardEvent) => {
    if (isOurs(e)) return;
    const key = keyOf(e);
    const plain = !(e.ctrlKey || e.metaKey || e.altKey || e.isComposing || typing(doc, e));
    if (e.repeat && second?.code === e.code) return second.ours ? take(e, false) : undefined;
    second = null;
    const after = goTo.next(key, e.shiftKey, plain, e.timeStamp);
    const rows = select.next(key, e.shiftKey, plain, e.timeStamp);
    if (!plain) return;
    // (Not before: for this the screen is brought up to date, which no letter in a reply has to wait for.)
    const m = mode();
    if (m === 'off') return;
    // (Whatever of Gmail's is open closes by it, and nothing else does: the email stays, and the keys where they are.)
    if (key === 'Escape' && escapes(m) && popupUp(doc)) return;
    if (windowUp(doc)) return key !== 'Escape' && stops(m, key) ? take(e, false) : undefined;
    const button = buttonOf(m, e);
    if (button && (e.key === 'Enter' || e.key === ' ')) return take(e, true);
    let ours = true;
    try {
      if (after && goesFrom(m)) {
        ours = !goesOn(m, after, key);
        second = { code: e.code, ours };
        if (after === 'inbox') hands.inbox();
        if (after === 'place' && key === 'a') hands.allMail();
      } else if (rows && ticksRows(m)) hands.tick(rows);
      else ours = act(m, key, e);
    } finally {
      // (Also when something of ours failed over it: on its own Gmail would do with it whatever it does to the row we do not show.)
      if (ours) {
        button?.blur();
        take(e, false);
      }
    }
  };
  const after = (e: KeyboardEvent) => {
    if (isOurs(e)) return;
    if (!held.has(e.code)) return;
    take(e, held.get(e.code)!);
    if (e.type === 'keyup') held.delete(e.code);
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
