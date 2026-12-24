/**
 * Gmail's own window for a new message, opened for the button in the head
 * of our panel. Gmail's button for it stands in its menu, and is in the
 * page also while that menu is out of sight. It takes the mouse going down
 * and up on it, and the click after it (as the structure in use presses it,
 * live 2026-12-08: the window opens, and Gmail notes it in its address as
 * "?compose=new").
 */
import type { Env } from './env';
import { press, tap } from './press';

/** Gmail's Compose button, by its look and by the name Gmail gives it. */
const BUTTONS = ['.T-I.T-I-KE', 'div[role="button"][gh="cm"]'];

export function openCompose(env: Env): void {
  for (const one of BUTTONS) {
    const button = env.doc.querySelector(one);
    if (!button) continue;
    press(button);
    tap(button);
    return;
  }
  // Without the button Gmail opens the window for that address, over whatever view it shows. (One that is
  // open already is in the address too: that one is left alone.)
  const at = env.hash();
  if (!at.includes('?')) env.go(`${at || 'inbox'}?compose=new`);
}
