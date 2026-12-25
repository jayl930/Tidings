/**
 * The buttons at the right end of the header above our list: what can be
 * done with the whole bundle on screen. They look and move as in the
 * structure in use (ui/header: the drawings and the lines of the style
 * sheet are copied from there), which has them look like the ones in
 * Gmail's own toolbar: a 20px drawing, a round spot under the mouse, and
 * below it what the button does.
 *
 * - They are the same elements for as long as the header has any: the
 *   header says another bundle after each click, and a button that was made
 *   anew under the mouse blinked, and its words went and came back.
 * - A click leaves the browser's focus where it was, and with it the keys.
 *   Tab still goes to them.
 * - "View all" is the last one: it stays while the other two go, and must
 *   not move under the mouse then. (A second click landed on Trash all, live
 *   2026-12-21, in the structure in use.) It is lit while every conversation
 *   with the bundle's label is on screen, and leads back then.
 */
import { el, icon } from './el';

/** What a click asks for. */
export interface HeaderAsks {
  /** Every conversation of the bundle on screen is archived, or deleted. */
  clear(how: 'archive' | 'trash'): void;
  /** Every conversation with the bundle's label comes on screen, or its mail in the inbox again. */
  viewAll(): void;
}

/** Which buttons there are. */
export interface ActsState {
  /** The two for the whole bundle. */
  clear: boolean;
  /** "View all": whether it is lit, and whether a key does the same. Null: this bundle has none. */
  all: { on: boolean; key: boolean } | null;
}

/** Material Symbols "archive" and "delete", outline (Apache 2.0), as in Gmail's toolbar. */
const ARCHIVE =
  'm480-276 144-144-51-51-57 57v-150h-72v150l-57-57-51 51 144 144ZM216-624v408h528v-408H216Zm0 480q-29.7 0-50.85-21.15Q144-186.3 144-216v-474q0-14 5.25-27T165-741l54-54q11-11 23.94-16 12.94-5 27.06-5h420q14.12 0 27.06 5T741-795l54 54q10.5 11 15.75 24t5.25 27v474q0 29.7-21.15 50.85Q773.7-144 744-144H216Zm6-552h516l-48-48H270l-48 48Zm258 276Z';
const TRASH =
  'M312-144q-29.7 0-50.85-21.15Q240-186.3 240-216v-480h-48v-72h192v-48h192v48h192v72h-48v479.57Q720-186 698.85-165T648-144H312Zm336-552H312v480h336v-480ZM384-288h72v-336h-72v336Zm120 0h72v-336h-72v336ZM312-696v480-480Z';
/** Material Symbols "stacked_email", outline (Apache 2.0). */
const STACK =
  'M264-288q-29.7 0-50.85-21.15Q192-330.3 192-360v-384q0-29.7 21.15-50.85Q234.3-816 264-816h528q29.7 0 50.85 21.15Q864-773.7 864-744v384q0 29.7-21.15 50.85Q821.7-288 792-288H264Zm264-192L264-656v296h528v-296L528-480Zm0-86 264-178H264l264 178ZM120-144q-29 0-50.5-21.5T48-216v-456h72v456h600v72H120Zm672-512v-88H264v88-88h528v88Z';

/** (Tooltips in the colours of Gmail's own.) */
export const ACTS_CSS = `
:host { --tip-bg: #3c4043; --tip-ink: #ffffff; }
:host([data-theme="dark"]) { --tip-bg: #e3e3e3; --tip-ink: #1f1f1f; }
.bh-acts { display: flex; gap: 2px; flex: none; margin: -4px -8px -4px 0; } /* 36px circles in the 28px line; the drawings end where the line's padding does */
.bh-icon {
  position: relative; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; background: transparent; color: var(--ink-2); cursor: pointer;
  transition: background var(--t) var(--ease);
}
.bh-icon:hover { background: var(--bg-hover); }
.bh-icon.on { background: var(--bg-sel); color: var(--accent); }
.bh-icon:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.bh-icon[data-tip]:hover::after, .bh-icon[data-tip]:focus-visible::after {
  content: attr(data-tip); position: absolute; top: calc(100% + 2px); left: 50%; transform: translateX(-50%);
  padding: 4px 8px; border-radius: 4px; background: var(--tip-bg); color: var(--tip-ink);
  font: 500 12px/16px var(--font-num); white-space: nowrap; pointer-events: none; z-index: 1;
  animation: tip 120ms ease 400ms both;
}
/* The last one's words end at its drawing: centred they ran past the card. */
.bh-icon[data-tip]:last-child::after { left: auto; right: 0; transform: none; }
@keyframes tip { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .bh-icon[data-tip]::after { animation: none; } }
`;

/** The buttons in their box, and the call that says which of them there are: false where none is. */
export function headerActs(doc: Document, asks: HeaderAsks): { box: HTMLElement; show(s: ActsState): boolean } {
  const button = (name: string, drawing: string, click: () => void): HTMLElement => {
    const b = el(doc, 'button', 'bh-icon', icon(doc, '', '0 -960 960 960', 20, drawing));
    b.setAttribute('aria-label', name);
    b.setAttribute('data-tip', name);
    b.addEventListener('click', click);
    return b;
  };
  const clear = [button('Archive all', ARCHIVE, () => asks.clear('archive')), button('Trash all', TRASH, () => asks.clear('trash'))];
  const all = button('View all', STACK, () => asks.viewAll());
  const box = el(doc, 'div', 'bh-acts');
  box.addEventListener('mousedown', (e) => e.preventDefault());
  const show = (s: ActsState): boolean => {
    if (!s.clear) for (const b of clear) b.remove();
    else if (!clear[0]!.parentNode) box.prepend(...clear);
    if (!s.all) all.remove();
    else {
      all.classList.toggle('on', s.all.on);
      all.setAttribute('aria-label', s.all.on ? 'Inbox only' : 'View all');
      all.setAttribute('aria-pressed', String(s.all.on));
      all.setAttribute('data-tip', (s.all.on ? 'Back to inbox mail' : 'View all') + (s.all.key ? ' (v)' : ''));
      if (!all.parentNode) box.append(all);
    }
    return s.clear || !!s.all;
  };
  return { box, show };
}
