/**
 * The button that switches bundles off and on, in Gmail's top bar: a round
 * icon button like Gmail's own there, filled and tinted while bundles are
 * on, an outline while they are off. Look, words and motion are those of the
 * button in the structure in use (ui/topbar/onOffLook.ts), to the pixel. One
 * thing its style sheet does not say: while bundles are on, its icon is in
 * the grey of Gmail's own icons there (68,71,70 where the sheet says
 * 4,30,73: live 2026-12-25, in the light theme). It stands in Gmail's page,
 * where a rule of Gmail's for the icons of the top bar wins.
 *
 * It is the one thing of ours that stays on the page while bundles are off:
 * it is how they come back.
 *
 * The element itself is the button: its name, its tooltip (Gmail shows one
 * for every element with data-tooltip) and the browser's focus are on it,
 * in the page. How it looks is in its shadow root, where Gmail's style
 * sheets do not reach.
 *
 * Two scripts draw it, one after the other: the one that runs before Gmail
 * draws puts it in the first frame of the top bar, and the one that starts
 * everything goes on with that same element. So whoever draws it next only
 * changes what is different: made anew, it would blink.
 */
import { el, icon, rootOf, setTheme } from './el';

/** The id of the button's element. */
export const ONOFF_ID = 'tidings-onoff';

/** Three sheets on top of each other, filled or their outline, in Gmail's size for the icons there. */
const FILLED = 'M12 3 2 8.5l10 5.5 10-5.5zm-7.9 9.3L2 13.5 12 19l10-5.5-2.1-1.2L12 16.7zm0 4L2 17.5 12 23l10-5.5-2.1-1.2L12 20.7z';
const OUTLINE = 'M12 3.5 3.5 8.2 12 13l8.5-4.8zM3.5 12.5 12 17.2l8.5-4.7M3.5 16.8 12 21.5l8.5-4.7';

const CSS = `
:host { flex: none; align-self: center; box-sizing: content-box; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; margin: 0 4px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #444746; cursor: pointer; outline: none; transition: background-color 150ms cubic-bezier(.2,0,0,1); -webkit-tap-highlight-color: transparent; }
:host(:hover) { background: rgba(68,71,70,.08); }
:host(:focus-visible) { box-shadow: 0 0 0 2px #0b57d0; }
:host([aria-pressed="true"]) { background: #d3e3fd; color: #041e49; }
:host([aria-pressed="true"]:hover) { background: #c2d7f8; }
:host([aria-pressed="true"]) svg { color: #444746; }
:host([data-theme="dark"]) { color: #c4c7c5; }
:host([data-theme="dark"]:hover) { background: rgba(227,227,227,.08); }
:host([data-theme="dark"][aria-pressed="true"]) { background: #004a77; color: #c2e7ff; }
:host([data-theme="dark"][aria-pressed="true"]) svg { color: inherit; }
:host([data-theme="dark"][aria-pressed="true"]:hover) { background: #0b5a8c; }
svg { display: block; width: 20px; height: 20px; pointer-events: none; }
`;

/** The button's element, new: not drawn yet. */
export function makeOnOff(doc: Document): HTMLElement {
  const host = el(doc, 'div');
  host.id = ONOFF_ID;
  host.setAttribute('role', 'button');
  host.tabIndex = 0;
  return host;
}

const say = (at: Element, name: string, value: string): void => {
  if (at.getAttribute(name) !== value) at.setAttribute(name, value);
};

/** The button says that bundles are on, or off, in the colours of Gmail's theme. */
export function drawOnOff(host: HTMLElement, on: boolean, dark: boolean): void {
  let path = host.shadowRoot?.querySelector('path');
  if (!path) {
    const svg = icon(host.ownerDocument, '', '0 0 24 24', 20, '');
    path = svg.querySelector('path')!;
    path.setAttribute('stroke-linejoin', 'round');
    rootOf(host, CSS).append(svg);
  }
  setTheme(host, dark);
  const label = on ? 'Turn off bundles' : 'Turn on bundles';
  say(host, 'aria-label', label);
  say(host, 'aria-pressed', String(on));
  say(host, 'data-tooltip', `${label} (⇧\\)`);
  for (const [name, value] of [['d', on ? FILLED : OUTLINE], ['fill', on ? 'currentColor' : 'none'], ['stroke', on ? 'none' : 'currentColor'], ['stroke-width', on ? '0' : '1.9']] as const) say(path, name, value);
}
