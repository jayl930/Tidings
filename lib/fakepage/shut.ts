/**
 * How a menu of Gmail's that is closed stays in the page, on the page made
 * for tests. Gmail keeps a menu once it was made, and shows the same element
 * again the next time. That one closes by an inline display:none was seen of
 * the label menu, of Move to and of the menu of a row. Snooze's was looked up
 * last (round 19, below): until then a scene said how, and all the ways are
 * still here, for nothing of ours may go by one alone:
 * - 'seen': as it was seen on real Gmail. Snooze's menu is a new element each
 *   time, in its last place and size from the start, and Escape takes it off the
 *   page 3 to 17ms later. Move to is one element from the start, without a role
 *   until it is first opened. It keeps its classes, its width and its place when
 *   it is closed, and gets display:none 18ms after the Escape. (All others as
 *   'display'.)
 * - 'display', 'visibility': that style is written on the menu itself.
 * - 'class': a class of its own hides it, and nothing is written on it.
 * - 'size': the same, and it is there with no width and no height.
 * - 'clear': the same, and it is there and transparent.
 * - 'gone': it is taken off the page.
 *
 * `together`: with the first menu that is opened the others are made too,
 * closed. That is a guess, and what would explain best what was seen.
 */
export type Shuts = 'seen' | 'display' | 'visibility' | 'class' | 'size' | 'clear' | 'gone';
export const SHUTS: readonly Shuts[] = ['seen', 'display', 'visibility', 'class', 'size', 'clear', 'gone'];

const CLASS: Partial<Record<Shuts, string>> = { class: 'fake-shut', size: 'fake-flat', clear: 'fake-clear' };
const CSS = `
.fake-shut { display: none; }
.fake-flat { width: 0 !important; height: 0 !important; min-width: 0 !important; padding: 0 !important; overflow: hidden; }
.fake-clear { opacity: 0; pointer-events: none; }
`;

interface Way {
  how: Shuts;
  together: boolean;
  makers: (() => void)[];
  /** Where the menu of a toolbar's button comes up, px from the window's left edge. */
  left: number;
  /** It is hidden only later: who does it then. */
  later?: (hide: () => void) => void;
}
const ways = new WeakMap<Document, Way>();
const wayOf = (doc: Document): Way => {
  if (!ways.has(doc)) ways.set(doc, { how: 'display', together: false, makers: [], left: 380 });
  return ways.get(doc)!;
};

/** Menus of this page come and go as they do on real Gmail. */
export const asSeen = (doc: Document): boolean => wayOf(doc).how === 'seen';

/** From here on menus of this page close so. */
export function shutBy(doc: Document, how: Shuts, together = false): void {
  Object.assign(wayOf(doc), { how, together });
  if (doc.getElementById('fake-shut')) return;
  const st = doc.createElement('style');
  st.id = 'fake-shut';
  st.textContent = CSS;
  (doc.head ?? doc.documentElement).append(st);
}

/** A menu that is closed is still seen for a moment: `later` hides it then. */
export const shutLate = (doc: Document, later: Way['later']): void => void Object.assign(wayOf(doc), { later });

/** `make` puts a menu into the page, closed: it runs as the first menu of the page is opened, where the scene says so. */
export const madeWithTheFirst = (doc: Document, make: () => void): void => void wayOf(doc).makers.push(make);

/** The menus of the toolbar's buttons come up there, as in a window of another width: near its right edge one that is wide as it comes is partly outside. */
export const menusAt = (doc: Document, left: number): void => void Object.assign(wayOf(doc), { left });
export const menuLeft = (doc: Document): string => `${wayOf(doc).left}px`;

/** Some menu is opened. */
export function firstOpened(doc: Document): void {
  const way = wayOf(doc);
  if (way.together) for (const make of way.makers.splice(0)) make();
}

/** This menu is closed. (What hid it another way before goes, so that a scene may change its mind.) */
export function shut(el: HTMLElement): void {
  const { how, later } = wayOf(el.ownerDocument);
  if (later) later(() => hide(el, how));
  else hide(el, how);
}
function hide(el: HTMLElement, how: Shuts): void {
  if (how === 'display' || how === 'seen') el.style.display = 'none';
  else if (how === 'visibility') el.style.visibility = 'hidden';
  else if (how === 'gone') el.remove();
  else el.classList.add(CLASS[how]!);
}

/** It is open, in `home`. */
export function open(el: HTMLElement, home: HTMLElement): void {
  firstOpened(el.ownerDocument);
  if (el.parentNode !== home) home.append(el);
  el.classList.remove(...Object.values(CLASS));
  if (el.style.display === 'none') el.style.display = '';
  if (el.style.visibility === 'hidden') el.style.visibility = '';
}

export const isShut = (el: HTMLElement): boolean => !el.isConnected || el.style.display === 'none' || el.style.visibility === 'hidden' || Object.values(CLASS).some((c) => el.classList.contains(c));
