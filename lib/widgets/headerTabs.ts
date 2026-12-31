/**
 * Inbox, Sent, All: beside the name of a pinned bundle in the header, which
 * part of the mail with its label is on screen. A click shows another. The one
 * on show has the background of the bundle that is on screen in the panel.
 *
 * - They stand right after the name, and not at the header's end: there they
 *   moved as the buttons that clear the bundle went (headerActs.ts).
 * - They are the same elements for as long as the header has any, and a click
 *   leaves the browser's focus where it was, as with those buttons.
 * - Where our list is narrow, beside an open email, there is no room for them:
 *   the name has it. Only one that is lit is left then, for it says what is on
 *   show, and a click on it leads back to the inbox.
 */
import type { Part } from '../core/types';
import { el } from './el';

export interface TabsState {
  on: Part;
  /** The keys that do the same. Left out: that one is turned off. */
  keys: { sent?: string; all?: string };
}

const TABS: readonly { part: Part; name: string; what: string }[] = [
  { part: 'inbox', name: 'Inbox', what: 'Inbox mail' },
  { part: 'sent', name: 'Sent', what: 'Conversations you wrote in' },
  { part: 'all', name: 'All', what: 'All mail, archived too' },
];

/** The header has no room for all of them below this width, px. */
const NARROW = 480;

export const TABS_CSS = `
/* (That it is asked how wide it is makes it a layer of its own: its tooltips stay above what comes below it.) */
:host { container-type: inline-size; position: relative; z-index: 1; }
.bh-tabs { display: flex; gap: 2px; flex: none; margin: -2px 0 -2px 6px; } /* 28px in a line of 28 */
.bh-tab {
  position: relative; height: 28px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent;
  font: 400 13px/28px var(--font); color: var(--ink-3); cursor: pointer; white-space: nowrap;
  transition: background var(--t) var(--ease);
}
/* Each is as wide as with its word in the weight of the one that is lit: the others would move with it (1.4px, live 2026-12-31). */
.bh-tab::before { content: attr(data-name); display: block; height: 0; overflow: hidden; visibility: hidden; font-weight: 500; }
.bh-tab:hover { background: var(--bg-hover); }
.bh-tab.on { background: var(--bg-sel); color: var(--ink); font-weight: 500; }
.bh-tab:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
@container (max-width: ${NARROW}px) {
  .bh-tab:not(.on), .bh-tab.on[data-part="inbox"] { display: none; }
  .bh-tabs { margin-left: 0; }
}
`;

/** The three in their box, and the call that says which one is lit. `view`: what a click asks for. */
export function headerTabs(doc: Document, view: (part: Part) => void): { box: HTMLElement; show(s: TabsState): void } {
  const alone = (b: HTMLElement): boolean => doc.defaultView!.getComputedStyle(b.previousElementSibling ?? b).display === 'none';
  const tabs = TABS.map(({ part, name }) => {
    const b = el(doc, 'button', 'bh-tab', name);
    b.setAttribute('data-part', part);
    b.setAttribute('data-name', name);
    b.addEventListener('click', () => view(b.classList.contains('on') && alone(b) ? 'inbox' : part));
    return b;
  });
  const box = el(doc, 'div', 'bh-tabs', ...tabs);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Show');
  box.addEventListener('mousedown', (e) => e.preventDefault());
  const show = ({ on, keys }: TabsState): void =>
    TABS.forEach(({ part, what }, i) => {
      const key = part === 'inbox' ? undefined : keys[part];
      tabs[i]!.classList.toggle('on', part === on);
      tabs[i]!.setAttribute('aria-pressed', String(part === on));
      tabs[i]!.setAttribute('data-tip', what + (key ? ` (${key})` : ''));
    });
  return { box, show };
}
