/**
 * What of Gmail's has the keys to itself: a text that is being typed, a
 * menu, a window it has open, its viewer for attachments. Which of its
 * elements those are is known here. That no key of ours does anything then
 * is for keys.ts to see to. (All of it as in the structure in use, which
 * learned it on real Gmail: lib/keys/typing.ts, lib/keys/controller.ts.)
 *
 * - A key pressed in a field, in a menu or in a dialog is for that. So is
 *   one pressed anywhere in the box of a reply (div.M9), its buttons too:
 *   the arrow down goes from the last line to the button for the quoted
 *   text, and the left arrow there closed the email with the reply half
 *   written (live 2026-12-18).
 * - While the viewer is up (Gmail notes it in its address, "?projector=1")
 *   every key is the viewer's, whatever has the browser's focus.
 * - Escape is for whatever of Gmail's is open over the page: it closes
 *   that, and the email stays. The box with the details of a sender
 *   (.ajA) has no role, and counts all the same (live 2026-12-22).
 * - A new message in a window at the corner (a dialog, too) is not open over
 *   anything: the user goes on reading beside it. Its keys are the ones that
 *   are pressed in it, and Escape anywhere else closes the email. (In the
 *   structure in use Escape did nothing then.)
 * - Gmail keeps a window it closed in the page, laid out and out of sight
 *   (live 2026-12-16): what cannot be seen is not open. The label menu that
 *   is opened out of sight for our own work (menu.ts) is not either.
 */
import type { Env } from './env';

const TYPED_IN = [
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], .M9',
  ...['textbox', 'combobox', 'searchbox', 'menu', 'menuitem', 'listbox', 'spinbutton', 'slider', 'dialog', 'alertdialog'].map((role) => `[role="${role}"]`),
].join(', ');

/** Something is being typed, or a menu or a dialog of Gmail's has the keys. */
export function typing(doc: Document, e: Pick<Event, 'target'>): boolean {
  return [e.target, doc.activeElement].some((at) => !!(at as Element | null)?.closest?.(TYPED_IN));
}

/** It can be seen. */
function shown(el: HTMLElement): boolean {
  if (el.closest('[aria-hidden="true"]') || el.getBoundingClientRect().height <= 0) return false;
  const css = el.ownerDocument.defaultView?.getComputedStyle(el);
  return css?.visibility !== 'hidden' && css?.opacity !== '0';
}
const anyShown = (doc: Document, what: string): boolean => [...doc.querySelectorAll<HTMLElement>(what)].some(shown);

/** Gmail's viewer for attachments is up. */
export const viewerUp = (env: Env): boolean => /[?&]projector=1/.test(env.hash()) || anyShown(env.doc, '[role="dialog"].aLF-aPX');

/** A window with a message being written in it: it stands beside what is read, and is in nobody's way. */
const MESSAGE = '.M9, [contenteditable="true"]';
/** Something of Gmail's is open over the page that Escape closes. */
export const popupUp = (doc: Document): boolean =>
  anyShown(doc, '[role="menu"], [role="alertdialog"], [role="listbox"], div[role="main"] .ajA') || [...doc.querySelectorAll<HTMLElement>('[role="dialog"]')].some((el) => shown(el) && !el.querySelector(MESSAGE));
