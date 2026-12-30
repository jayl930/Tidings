/**
 * Our own notice, in the place of Gmail's: a copy of the notice Gmail
 * shows at the bottom left ("Conversation archived. Undo"), built of
 * Gmail's own classes and put in Gmail's own notice area, so that Gmail's
 * style sheet gives it the same look and the same place in every theme.
 * Everything known about Gmail's markup for that is here.
 *
 * What is known of Gmail's (live, 2026-12-24): the element is div.b8.UC
 * (role alert, aria-live assertive, aria-atomic), with bAp while it is on
 * show; in it div.J-J5-Ji with div.UD, div.vh (the dark box) and div.UB.
 * In the box span.aT, new for each notice, with the words in span.bAq and,
 * where Gmail offers it, Undo in span.bAo; then the button that closes it,
 * div.bBe. It is whole in its first frame and gone in one: no motion.
 *
 * - Ours stands right after Gmail's own element, never before it, and
 *   Gmail's own is never changed: its Undo is still there to be pressed.
 *   While ours stands, a rule of ours keeps Gmail's out of sight: ours is
 *   what shows, in the very place Gmail's has.
 * - Nothing on the page moves for any of it. The box of the notice is fixed
 *   in the window, but the element it is in is a line of the page above the
 *   row with our list, whether a notice is up or not: with display:none on
 *   it the whole list stood 18px higher for just as long (live, round 26).
 *   So Gmail's is kept out of sight by its visibility and stays in the
 *   layout, and ours is out of the layout: there is no second line for it.
 * - Ours has a mark of its own (OUR_NOTICE), and whoever reads Gmail's
 *   notice (dom.ts, and `noticeUp` here) passes it over.
 * - It is a new element each time, so that a screen reader says it again.
 *   Showing it never moves the focus.
 * - Its button is ours to answer: Gmail knows nothing of it. A click on it,
 *   and Enter or Space while it has the focus, are taken before anyone
 *   else hears of them, and whoever put the notice up is told.
 * - Under the pointer Gmail's button has a round shade behind it, 40px wide
 *   (white at 8%). Ours was seen without one (live, 2026-12-24; whether
 *   Gmail's rule does not reach it or the pointer was not a real one is not
 *   known), so a rule of ours says the same for it, on the same part of the
 *   button: where Gmail's rule reaches it, the shade is there once.
 *
 * And both start at our list, not over the foot of the panel of bundles:
 * Gmail puts its notice 24px right of where its menu ends, which is where
 * the panel stands, so both are moved by the width the panel has at the moment.
 */
import { PANEL, PANEL_W, RAIL_W } from './column';
import { notice, OUR_NOTICE } from './dom';

const STYLE_ID = 'tidings-notice';
const OURS = `div.b8.UC[${OUR_NOTICE}]`;
/** On the page's root element while Gmail's notice is for something nobody pressed a key for (hush.ts). */
export const HUSHED = 'data-tidings-hushed';
/** The same while ours stands. (Not told by a `:has()`: reader.ts, SUBJECT.) */
export const NOTICED = 'data-tidings-noticed';
/** The button that closes the notice. */
const CLOSE = 'div.bBe';

/** What `sel` finds is out of sight with all that is in it, and has its room on the page as ever. */
const unseen = (sel: string): string => `${sel}, ${sel} * { visibility: hidden !important; }`;

/** The style sheet for the place both notices have. */
export const noticeCss = (): string => `
html[${PANEL}="wide"] .b8.bAp .vh { translate: var(--tidings-panel-w, ${PANEL_W}px) 0; }
html[${PANEL}="rail"] .b8.bAp .vh { translate: ${RAIL_W}px 0; }
${unseen(`html[${NOTICED}] div.b8.UC:not([${OUR_NOTICE}])`)}
${OURS} ${CLOSE}:hover:not(:focus)::before { content: ""; display: block; position: absolute; top: -10px; left: -10px; width: 40px; height: 40px; box-sizing: border-box; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.08); box-shadow: none; opacity: 1; transform: none; }
${unseen(`html[${HUSHED}] div.b8.UC:not([${OUR_NOTICE}])`)}
${OURS} { position: absolute !important; }
`;

/**
 * Our style sheet for the notices is on the page (once), and no notice an
 * earlier run of this code left behind. `onClose` runs when the user
 * presses the button of ours; taking the notice away is up to it. To be
 * called before anyone else listens for keys (screen/keys.ts): the first
 * to listen is the first to hear. Returns the call that leaves Gmail's
 * notice area as it is without us.
 */
export function installNotice(doc: Document, onClose: () => void): () => void {
  hideNotice(doc);
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = noticeCss();
    (doc.head ?? doc.documentElement).append(st);
  }
  const unlisten = listen(doc, onClose);
  return () => {
    unlisten();
    hideNotice(doc);
    doc.getElementById(STYLE_ID)?.remove();
  };
}

/** Runs `onClose` for each press of the button on our notice, by the mouse or by a key. */
function listen(doc: Document, onClose: () => void): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const onIt = (e: Event): boolean => !!(e.target as Element | null)?.closest?.(`${OURS} ${CLOSE}`);
  const take = (e: Event): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const click = (e: Event): void => {
    if (!onIt(e)) return;
    take(e);
    onClose();
  };
  /** The key that closed the notice and is still down. The button is gone by then: what more comes of that key is not for the list. */
  let held: string | null = null;
  const key = (e: KeyboardEvent): void => {
    if (e.type === 'keydown' && !(e.repeat && e.code === held)) {
      held = null;
      if ((e.key !== 'Enter' && e.key !== ' ') || e.ctrlKey || e.metaKey || e.altKey || !onIt(e)) return;
      held = e.code;
      take(e);
      onClose();
      return;
    }
    if (e.code !== held) return;
    if (e.type === 'keyup') held = null;
    take(e);
  };
  const KEYS = ['keydown', 'keypress', 'keyup'] as const;
  win.addEventListener('click', click, true);
  for (const type of KEYS) win.addEventListener(type, key, true);
  return () => {
    win.removeEventListener('click', click, true);
    for (const type of KEYS) win.removeEventListener(type, key, true);
  };
}

/** What stands inside the notice, as Gmail builds it for one without an Undo ("Action undone."). */
function inside(doc: Document, words: string): HTMLElement {
  const el = (tag: string, name: string, ...children: (Node | string)[]): HTMLElement => {
    const e = doc.createElement(tag);
    e.className = name;
    e.append(...children);
    return e;
  };
  const close = el('div', 'bBe', el('div', 'bBf'));
  close.setAttribute('tabindex', '0');
  close.setAttribute('role', 'button');
  close.setAttribute('aria-label', 'Close');
  return el('div', 'J-J5-Ji', el('div', 'UD'), el('div', 'vh', el('span', 'aT', el('span', 'bAq', words)), close), el('div', 'UB'));
}

/** Our notice says `words`, in place of whatever it said. */
export function showNotice(doc: Document, words: string): void {
  hideNotice(doc);
  const gmails = doc.querySelector<HTMLElement>(`div.b8.UC:not([${OUR_NOTICE}])`);
  const ours = doc.createElement('div');
  ours.className = 'b8 UC bAp';
  ours.setAttribute(OUR_NOTICE, '');
  // Said to a screen reader the way Gmail's own is.
  ours.setAttribute('role', gmails?.getAttribute('role') ?? 'alert');
  ours.setAttribute('aria-live', gmails?.getAttribute('aria-live') ?? 'assertive');
  ours.setAttribute('aria-atomic', gmails?.getAttribute('aria-atomic') ?? 'true');
  ours.append(inside(doc, words));
  // (Gmail always had its element when it was looked at. Without one the words are still said.)
  if (gmails) gmails.after(ours);
  else doc.body.append(ours);
  doc.documentElement.setAttribute(NOTICED, '');
}

/** Our notice is taken off the page. */
export function hideNotice(doc: Document): void {
  for (const el of doc.querySelectorAll(OURS)) el.remove();
  doc.documentElement.removeAttribute(NOTICED);
}

/** One notice of Gmail's: the element its words stand in, and the words. */
export interface NoticeUp {
  el: Element | null;
  words: string;
}

/** Gmail's own notice as it is on show at this moment. None: it shows none. */
export function noticeUp(doc: Document): NoticeUp | null {
  const vh = notice(doc)?.querySelector('div.vh');
  return vh ? { el: vh.querySelector('span.aT'), words: vh.textContent ?? '' } : null;
}

/** `now` is another notice than `was`: Gmail builds the words of each anew. */
export const isNewNotice = (was: NoticeUp | null, now: NoticeUp | null): boolean => !!now && (now.el !== was?.el || now.words !== was.words);
