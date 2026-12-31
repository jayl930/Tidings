/**
 * What of Gmail's has the keys to itself: a text that is being typed, a
 * menu, a window it has open, its viewer for attachments. Which of its
 * elements those are is known here. That no key of ours does anything then
 * is for keys.ts to see to. (All of it was learned on real Gmail.)
 *
 * - A key pressed in a field, in a menu or in a dialog is for that. So is
 *   one pressed anywhere in the box of a reply (div.M9), its buttons too:
 *   the arrow down goes from the last line to the button for the quoted
 *   text, and the left arrow there closed the email with the reply half
 *   written (live 2026-12-18).
 * - A menu of a toolbar's button may leave the focus on that button, which
 *   hears its keys then: that of More does (live in 1.0.511). So a key pressed
 *   there while such a menu is up is for the menu (`menuAt`): the arrows go
 *   through it, and Enter picks.
 * - While the viewer is up (Gmail notes it in its address, "?projector=1")
 *   every key is the viewer's, whatever has the browser's focus.
 * - Escape is for whatever of Gmail's is open over the page: it closes
 *   that, and the email stays. The box with the details of a sender
 *   (.ajA) has no role, and counts all the same (live 2026-12-22).
 * - A new message in a window at the corner (a dialog, too) is not open over
 *   anything: the user goes on reading beside it. Its keys are the ones that
 *   are pressed in it, and Escape anywhere else closes the email.
 * - Gmail keeps a window it closed in the page, laid out and out of sight
 *   (live 2026-12-16): what cannot be seen is not open. The label menu that
 *   is opened out of sight for our own work (menu.ts) is not either.
 * - What stands in something that is out of sight itself (`opacity: 0` on it, which
 *   what is inside does not say of itself) is not open either.
 * - A window of Gmail's that stands over the page has the keys wherever the
 *   browser's focus is (`windowUp`): its help of keyboard shortcuts takes no
 *   focus and has no role, and Escape did not close it over our list (live
 *   2026-12-25). So what tells is where such a thing stands, not what has the
 *   focus: over the middle of the page, or marked as one that has to be
 *   answered first. The card with a sender's details that comes up under the
 *   mouse, and a message being written at the corner, stand in nobody's way.
 * - None of it is ever in our own list, which with many rows is most of the
 *   page: what is asked of the page for a popup or a window passes that over
 *   (`outside`, dom.ts). (The viewer is asked of the whole page: by its class
 *   that takes next to no time, less than going around our list.)
 */
import { PART } from './bar';
import { gmailsMenus } from './barMenu';
import { clear } from './came';
import { outside } from './dom';
import type { Env } from './env';

const TYPED_IN = [
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], .M9, [aria-modal="true"], div.wa',
  ...['textbox', 'combobox', 'searchbox', 'menu', 'menuitem', 'listbox', 'spinbutton', 'slider', 'dialog', 'alertdialog'].map((role) => `[role="${role}"]`),
].join(', ');

/** A button of a toolbar of Gmail's. (Ours are copies of them, with a mark.) */
const BUTTON = `div.T-I[role="button"]:not([${PART}])`;
/** The menu of Gmail's a key pressed here is for: the one it is in, or, on a button of Gmail's, the one that is up. */
export const menuAt = (at: Element | null): HTMLElement | null =>
  at?.closest?.<HTMLElement>('div[role="menu"]') ?? (at?.closest?.(BUTTON) ? (gmailsMenus(at.ownerDocument).find((m) => !clear(m)) ?? null) : null);

/** Something is being typed, or a menu or a dialog of Gmail's has the keys. */
export function typing(doc: Document, e: Pick<Event, 'target'>): boolean {
  return [e.target, doc.activeElement].some((at) => !!(at as Element | null)?.closest?.(TYPED_IN) || !!menuAt(at as Element | null));
}

/** It can be seen. */
function shown(el: HTMLElement): boolean {
  if (el.closest('[aria-hidden="true"]') || el.getBoundingClientRect().height <= 0) return false;
  // (The browser's own word for it, with all that it stands in. By the first names of the two: Chrome before 121 knows no others.)
  return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
}
const anyShown = (doc: Document, what: string): boolean => [...doc.querySelectorAll<HTMLElement>(what)].some(shown);

/** Gmail's viewer for attachments is up. */
export const viewerUp = (env: Env): boolean => /[?&]projector=1/.test(env.hash()) || anyShown(env.doc, '[role="dialog"].aLF-aPX');

/** A window with a message being written in it: it stands beside what is read, and is in nobody's way. */
const MESSAGE = '.M9, [contenteditable="true"]';
/** Something of Gmail's is open over the page that Escape closes. */
export const popupUp = (doc: Document): boolean =>
  outside(doc, '[role="menu"], [role="alertdialog"], [role="listbox"], div[role="main"] .ajA').some(shown) || outside(doc, '[role="dialog"]').some((el) => shown(el) && !el.querySelector(MESSAGE));

/** Gmail's help of keyboard shortcuts (div.wa, which has no role), and whatever says of itself that it is to be answered first. */
const FIRST = '[aria-modal="true"], [role="alertdialog"], div.wa';
/** It stands over the middle of the page. */
function central(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView;
  const box = el.getBoundingClientRect();
  const [x, y] = [(view?.innerWidth ?? 0) / 2, (view?.innerHeight ?? 0) / 2];
  return box.left <= x && x <= box.right && box.top <= y && y <= box.bottom;
}
/** A window of Gmail's stands over the page: its help, a question, a dialog. (One with a page of its own in it, a frame, has the keys already where they are for it.) */
export const windowUp = (doc: Document): boolean =>
  outside(doc, `${FIRST}, [role="dialog"]`).some((el) => shown(el) && !el.querySelector(MESSAGE) && (el.matches(FIRST) || (!el.querySelector('iframe') && central(el))));
