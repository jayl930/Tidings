/**
 * The keys, while our screen is up. They are taken before Gmail hears
 * them, and Gmail's own list never gets a key: it is not on show, and
 * whatever a key did there would be done to a row the user cannot see.
 *
 * - Our list on show: the arrows and j / k move the cursor, Enter, o and
 *   the right arrow open its email, the left arrow hands the keys to the
 *   panel of bundles. Every other key Gmail's list could act on stops
 *   here, but for the few that have nothing to do with a list (KEEP).
 * - The keys that change mail are Gmail's own for it: e archives, Shift+I
 *   marks as read, Shift+U as unread. They act on what is under the keys
 *   at that moment (the ticked rows, else the email being read, else the
 *   cursor's row), named by conversation, and Gmail is told by the core:
 *   Gmail itself never gets such a key, not with an email up either. With
 *   our list beside the email (Gmail's split layout) the next email comes
 *   up after the one being read is archived; where an email has the
 *   screen to itself the list is back, the cursor on the row below. With
 *   the keys in the panel they do nothing: there they are about bundles.
 * - x ticks the cursor's row and unticks it again, wherever our list is on
 *   show with the keys. The cursor stays where it is. With an email up
 *   alone, or the keys in the panel, there is no row in sight that it could
 *   be about: it does nothing. Esc leaves the ticks as they are, as it does
 *   in the structure in use. The keys that change mail use them up, and
 *   opening an email (Enter, a click on a row) takes them off, as in Gmail.
 *   Rows ticked with an email up beside the list stay ticked as j and k go
 *   on to the next one, and are what e, Shift+I and Shift+U then change.
 * - z takes the last change back, wherever the keys are. With nothing of
 *   ours to take back it is like any other key.
 * - A key that changes mail or ticks a row does so once, however long it is held down.
 * - A letter with Shift is a key of its own: it never moves the cursor.
 * - The keys with the panel: down and j, up and k bring the next bundle
 *   and the one before on screen, Home and End the first and the last;
 *   the right arrow, Enter and Esc hand the keys back to the list. The
 *   rest stops here as it does in the list.
 * - An email asked for and not up yet: only our own keys do anything.
 *   What Gmail would do with a key, it would do to whatever it has up.
 *   So too on the way from one email to the next, while the one before
 *   is still on show (alone on show, the arrows do nothing then: our list
 *   is not there to move in), and for as long as Gmail is on its way.
 * - Gmail's reader shows the email being read: Esc, u and the left arrow
 *   close it, j / k (and the arrows, with our list beside it) go to the
 *   next email. Everything else but x and the keys that change mail is Gmail's:
 *   it is about the email on show.
 * - Gmail's own views, a text being typed, a menu or a dialog that is
 *   open, a key held with Ctrl, Alt or the command key: not ours.
 */
import type { Core } from '../core/core';
import type { Op } from '../core/types';

/** What the keys go by. */
export type KeyMode =
  /** Not our screen: every key is Gmail's. */
  | 'off'
  /** Our list, no email. */
  | 'list'
  /** Our list, no email, and the keys are with the panel of bundles. */
  | 'panel'
  /** An email was asked for and Gmail's reader does not show it yet: our list is on show, alone or beside the email that was up. */
  | 'coming'
  /** The same with no list of ours on show: Gmail's reader is still up with the email before, alone. */
  | 'changing'
  /** Gmail's reader shows the email being read, alone. */
  | 'reading'
  /** Gmail's reader shows it, with our list beside it. */
  | 'reading-split';

/** Keys that type something and still go on to Gmail from our list: search, compose, Gmail's help, a page down. */
const KEEP = new Set(['/', 'c', '?', ' ']);
/** Keys that type nothing and that Gmail's list acts on. The others (F5, Tab, Shift by itself) are never taken. */
const NAMED = new Set(['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Backspace', 'Delete']);
/** A key Gmail's list could act on. */
const forList = (key: string): boolean => (key.length === 1 ? !KEEP.has(key) : NAMED.has(key));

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
 * key. `beside`: our list stands beside the email being read (Gmail is in
 * its split layout). Returns the call that gives them back.
 */
export function installKeys(doc: Document, core: Core, mode: () => KeyMode, beside: () => boolean = () => false): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  /** Keys that were taken going down: their going up, and what they type, are taken too. */
  const held = new Set<string>();
  const take = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  /** The z that last went down took a change back. */
  let undid = false;

  /** The mail under the keys is changed (once for a key held down). Always ours: Gmail is told by the core. */
  const change = (op: Op, again: boolean): boolean => {
    if (!again) core.act(op, beside() ? 'next' : 'list');
    return true;
  };

  /**
   * What a key does here. True: it is ours, and Gmail does not get it.
   * `shift`: it is pressed with Shift. `again`: it is held down, and this
   * is one more of it.
   */
  const act = (m: KeyMode, key: string, shift: boolean, again: boolean): boolean => {
    const reading = m === 'reading' || m === 'reading-split';
    if (shift && /^[a-z]$/.test(key)) {
      if (m !== 'panel' && (key === 'i' || key === 'u')) return change({ type: 'read', on: key === 'i' }, again);
      return !reading && forList(key);
    }
    if (key === 'z') {
      // (Held down, it is whose it was when it went down.)
      if (!again) undid = core.undo() !== null;
      if (undid) return true;
    }
    if (key === 'e' && m !== 'panel') return change({ type: 'archive' }, again);
    if (key === 'x') {
      const id = core.view.cursor;
      if (!again && id !== null && (m === 'list' || m === 'coming' || m === 'reading-split')) core.pick(id);
      return true;
    }
    if (m === 'panel') {
      if (key === 'j' || key === 'ArrowDown') return core.step(1), true;
      if (key === 'k' || key === 'ArrowUp') return core.step(-1), true;
      if (key === 'Home') return core.step(-Infinity), true;
      if (key === 'End') return core.step(Infinity), true;
      if (key === 'ArrowRight' || key === 'Enter' || key === 'Escape') return core.zone('list'), true;
      return forList(key);
    }
    // With an email up alone the up and down arrows are not ours: they scroll it (and do nothing while it is on its way out).
    const arrows = m !== 'reading' && m !== 'changing';
    if (key === 'j' || (arrows && key === 'ArrowDown')) return core.move(1), true;
    if (key === 'k' || (arrows && key === 'ArrowUp')) return core.move(-1), true;
    if (m === 'list') {
      if (key === 'Enter' || key === 'o' || key === 'ArrowRight') core.open();
      else if (key === 'ArrowLeft') core.zone('panel');
      return forList(key);
    }
    if (key === 'Escape' || key === 'u' || key === 'ArrowLeft') return core.close(), true;
    // With the email up the rest is Gmail's. While it is still coming, Gmail has its list or another email up.
    return !reading && forList(key);
  };

  const down = (e: KeyboardEvent) => {
    const m = mode();
    if (m === 'off' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || elsewhere(doc, e)) return;
    if (!act(m, keyOf(e), e.shiftKey, e.repeat)) return;
    held.add(e.code);
    take(e);
  };
  const after = (e: KeyboardEvent) => {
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
