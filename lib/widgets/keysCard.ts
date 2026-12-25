/**
 * The card at the foot of the panel that says that Gmail's keyboard
 * shortcuts are off, with the button that turns them on. It is the one of
 * the structure in use (ui/panel/Panel.tsx, ShortcutsCard), in the same
 * words, look and place: over the words at the panel's foot, and not on the
 * rail. (Whether they are off: lib/engine/shortcuts.ts.)
 */
import { el } from './el';

/** 'off': the card is there. 'turning': the button was pressed, and Gmail's settings are on their way. Null: no card. */
export type KeysState = 'off' | 'turning' | null;

export const KEYS_CSS = `
.keys-off { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin: 0 10px 6px; padding: 10px 12px; border-radius: var(--r-m); background: var(--bg); box-shadow: 0 0 0 1px var(--line); color: var(--ink-2); font-size: 12px; line-height: 1.4; }
.keys-off b { color: var(--ink); font-weight: 600; font-size: 12.5px; }
.keys-off .turn-on { margin-top: 6px; border: 0; border-radius: 16px; padding: 6px 14px; background: var(--accent); color: var(--accent-ink); font: 500 12px/1.2 var(--font); cursor: pointer; }
.keys-off .turn-on:hover { box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
.keys-off .turn-on:disabled { opacity: .6; cursor: default; }
.rail .keys-off { display: none; }
`;

export class KeysCard {
  private card: HTMLElement;
  private button: HTMLButtonElement;

  /** `foot`: the card stands before it. */
  constructor(
    private foot: HTMLElement,
    turnOn: () => void,
  ) {
    const doc = foot.ownerDocument;
    this.button = el(doc, 'button', 'turn-on', 'Turn on');
    this.button.type = 'button';
    this.button.addEventListener('click', () => turnOn());
    this.card = el(doc, 'div', 'keys-off', el(doc, 'b', '', 'Keyboard shortcuts are off'), el(doc, 'span', '', "Tidings keys (e, d, arrows) need Gmail's shortcuts on."), this.button);
    this.card.setAttribute('role', 'status');
  }

  render(state: KeysState): void {
    if (!state) return this.card.remove();
    this.button.disabled = state === 'turning';
    const says = state === 'turning' ? 'Turning on…' : 'Turn on';
    if (this.button.textContent !== says) this.button.textContent = says;
    if (!this.card.isConnected) this.foot.before(this.card);
  }
}
