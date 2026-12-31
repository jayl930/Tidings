/**
 * Gmail's own window for a new message, opened for the button in the head
 * of our panel. Gmail's button for it stands in its menu, and is in the
 * page also while that menu is out of sight. It takes the mouse going down
 * and up on it, and the click after it (live 2026-12-08: the window opens, and
 * Gmail notes it in its address as "?compose=new").
 *
 * It takes Gmail 0.1 to 1 s until that window has the caret, at who the
 * message goes to. What is typed meanwhile is for it (lib/screen/replyKeys.ts,
 * which asks here what asks for one, and whether the caret is in it).
 */
import type { Door } from './env';
import { pressFor } from './press';

/** Gmail's Compose button, by its look and by the name Gmail gives it. */
const BUTTONS = ['.T-I.T-I-KE', 'div[role="button"][gh="cm"]'];

/** A click there asks Gmail for a new message. */
export const asksForMessage = (at: EventTarget | null): boolean => !!(at as Element | null)?.closest?.(BUTTONS.join());

/** The window this is in. */
export const messageAt = (at: Element | null): Element | null => at?.closest?.('[role="dialog"]') ?? null;

/** The caret is in a message in a window of its own, in its text or at who it goes to. (Not in the box of a reply under an email, which stands in no window.) */
export function inMessage(at: Element | null): boolean {
  const dialog = at?.matches('input, textarea, [contenteditable="true"]') ? messageAt(at) : null;
  return !!dialog?.querySelector('.M9, [contenteditable="true"]');
}

export function openCompose(env: Door): void {
  for (const one of BUTTONS) {
    const button = env.doc.querySelector(one);
    if (!button) continue;
    pressFor(button);
    return;
  }
  // Without the button Gmail opens the window for that address, over whatever view it shows. (One that is
  // open already is in the address too: that one is left alone.)
  const at = env.hash();
  if (!at.includes('?')) env.go('user', `${at || 'inbox'}?compose=new`);
}
