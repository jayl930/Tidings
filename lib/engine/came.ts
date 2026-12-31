/**
 * Which menu of Gmail's a press brought, and whether that one is still open.
 *
 * Gmail keeps a menu in its page once it was made, and shows the same element
 * again. The label menu and Move to are closed by an inline display:none
 * (live). How Snooze's is hidden nobody has looked up. Our wait took only a
 * menu that did not count as open before the press, and went by that one
 * sign: after any other menu in the same load, Snooze by its key said after
 * three seconds that it could not (live round 18, 4 of 4; that this was why
 * is likely, and not proven). So nothing here goes by one sign alone:
 * - What can be seen is what the browser says of it: display, visibility and
 *   size, whoever's style sheet makes them so. (Not its opacity: our own
 *   style sheet keeps a menu transparent until it stands in its place.)
 * - One that is in sight and was not before the press came of it. So did one
 *   that counted as in sight all along, where something that hides or shows
 *   a menu was written on it since: its style (but for its place), its class.
 * - One that is known to be the one this button opens is taken for it after a
 *   moment, also where nothing at all tells that it was opened anew.
 * - One known to belong to another button is never the one. (A label menu may
 *   come back on show by itself 65 to 100ms after it was closed: menu.ts.)
 * - It is closed when it cannot be seen, is again as it was before, or is
 *   transparent once it was not.
 *
 * Whoever keeps Gmail's menus out of sight by `visibility` meanwhile says so
 * (`veiled`): the browser says of all of them that they are hidden then.
 */
import { AWAY } from './dom';

/** A menu of Gmail's by what it is for, as far as that is known: Snooze's (live), Move to's, the label menu's, the one for a right click on a row. */
const KNOWN = { snooze: '.brx', move: '.aX2', labels: '.aX1', row: '.J-M-ayU' } as const;
export type MenuKind = keyof typeof KNOWN;

/** Which menu a button opens: by what it is for, or the very one it opened before. Null: nothing is known of it. */
export type Wanted = MenuKind | HTMLElement | null;

/** It is the menu of this kind. */
export const isOf = (menu: HTMLElement, kind: MenuKind): boolean => menu.matches(KNOWN[kind]);

/** A button that opens this kind, or one we know nothing of (null), may bring it. */
export const mayBe = (menu: HTMLElement, kind: MenuKind | null): boolean => (kind ? isOf(menu, kind) : !Object.values(KNOWN).some((cls) => menu.matches(cls)));

/** Known to be this one, known to be another, or neither. */
function is(menu: HTMLElement, kind: Wanted): 'yes' | 'no' | 'maybe' {
  if (typeof kind === 'string' ? menu.matches(KNOWN[kind]) : menu === kind) return 'yes';
  return menu.hasAttribute(AWAY) || Object.values(KNOWN).some((cls) => menu.matches(cls)) ? 'no' : 'maybe';
}

/** A page in which nothing has a size (one that is not drawn) does not tell what has none. */
const drawn = (doc: Document): boolean => doc.documentElement.getBoundingClientRect().width > 0;

/** Moved this far off the window's left or upper edge, px, a menu is put away. */
const OFF = -500;

/** It is there to be seen, but for how transparent it is. `veiled`: and but for our own style sheet, which hides all of them. */
export function inView(menu: HTMLElement, veiled = false): boolean {
  if (!menu.isConnected || menu.style.display === 'none' || menu.style.visibility === 'hidden') return false;
  if (parseFloat(menu.style.left) < OFF || parseFloat(menu.style.top) < OFF) return false;
  const doc = menu.ownerDocument;
  const css = doc.defaultView?.getComputedStyle(menu);
  if (css?.display === 'none' || (!veiled && css?.visibility === 'hidden')) return false;
  const { width, height } = menu.getBoundingClientRect();
  return (width > 0 && height > 0) || !drawn(doc);
}

/** It is there and transparent: closed, on its way, or kept so by our own style sheet. */
export const clear = (menu: HTMLElement): boolean => menu.ownerDocument.defaultView?.getComputedStyle(menu).opacity === '0';

/** What hides or shows a menu, as far as it is written on it. Where it stands is none of that. */
const written = (menu: HTMLElement): string =>
  [menu.className, menu.hidden, menu.getAttribute('aria-hidden'), (menu.getAttribute('style') ?? '').replace(/(^|;)\s*(--tidings-)?(left|top)\s*:[^;]*/g, '').replace(/[;\s]+/g, ' ').trim()].join('|');

/** After so long one that is known to be the right one, and is in sight, is taken for it whatever it says, ms. (In plain Gmail a menu was up 11 to 36ms after the press, Snooze's 85 after its key.) */
export const SURE_MS = 120;

export class Came {
  private before: ReadonlyMap<HTMLElement, { stood: 'yes' | 'no' | 'clear'; says: string }>;
  /** It says something else than before the press. */
  private changed = new WeakSet<HTMLElement>();
  /** It was there and not transparent since. (While it comes, and while our own style sheet keeps it so, it may well be.) */
  private solid = new WeakSet<HTMLElement>();

  /** To be made right before the press, and before our own style sheet hides anything for it. `menus`: all of Gmail's that are in the page, open or not. */
  constructor(
    private menus: () => readonly HTMLElement[],
    private veiled = false,
  ) {
    const stood = (m: HTMLElement) => (!inView(m) ? 'no' : clear(m) ? 'clear' : 'yes');
    this.before = new Map(menus().map((m) => [m, { stood: stood(m), says: written(m) }]));
  }

  /** The menu the press brought. `ms`: how long ago that was. Null: none yet. */
  menu(kind: Wanted, ms: number): HTMLElement | null {
    const all = this.menus().filter((m) => is(m, kind) !== 'no' && inView(m, this.veiled) && this.isNew(m, kind, ms));
    return all.find((m) => is(m, kind) === 'yes') ?? all[0] ?? null;
  }

  private isNew(menu: HTMLElement, kind: Wanted, ms: number): boolean {
    const was = this.before.get(menu);
    if (!was) return true;
    if (written(menu) !== was.says) {
      this.changed.add(menu);
      return true;
    }
    // (Transparent it can be there, and closed. And behind our own style sheet nobody can tell whether something else hides it.)
    if (was.stood === 'clear') return false;
    if (was.stood === 'no') return !this.veiled;
    return ms >= SURE_MS && is(menu, kind) === 'yes';
  }

  /** The one it brought is still open. */
  open(menu: HTMLElement): boolean {
    if (!inView(menu, this.veiled) || (this.changed.has(menu) && written(menu) === this.before.get(menu)!.says)) return false;
    if (!clear(menu)) this.solid.add(menu);
    else if (this.solid.has(menu)) return false;
    return true;
  }
}
