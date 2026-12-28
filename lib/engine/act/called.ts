/**
 * What the user does right after they asked for a menu of Gmail's (gmails.ts):
 * the next key, or the next press of the mouse. Before the menu is up that is
 * for our list, as every key and press is, and the menu is not wanted any more.
 *
 * It is heard before anyone else hears it, the keys of our list too: what the
 * key itself asks for may be another menu, and comes after the one that is
 * called off. So this listens from the moment it is made, which is before those
 * keys are taken (lib/screen/keys.ts).
 *
 * Between Gmail giving its menu the focus and that menu being seen a key goes to
 * something the user has not seen. That key was for our list: it is kept from
 * the menu, which lets go of the focus, and pressed once more on the page. What
 * a held key repeats, and Shift and its like alone, is nothing new.
 *
 * But for what is typed right behind the key for Move to: that menu has a box for
 * the name of a label, and in Gmail itself the box has the keys after 19ms. A letter
 * is for that box then, and calls nothing off (`keeps`, lib/screen/replyKeys.ts).
 */
import type { Env } from '../env';
import { isOurs, pressOnPage } from '../press';

/** Who wants to know. */
export interface Hears {
  /** The user has gone on to something else, or does something in the menu that is up. `closes`: a menu closes by it, with nothing picked. */
  next(closes: boolean): void;
  /** A menu that has the focus, and that nobody has seen yet. */
  unseen(): HTMLElement | null;
  /** A menu of Gmail's has the focus now. */
  focused(): void;
  /** The key is typed for the box of a menu that is still to come, and somebody keeps it until then. */
  keeps(e: KeyboardEvent): boolean;
  /** The user does this, before anyone else hears of it. */
  heard(e: Event): void;
}

const HELD = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'];
const inMenu = (at: EventTarget | null): boolean => !!(at as Element | null)?.closest?.('body > [role="menu"]');

export class Later {
  private stops: (() => void)[] = [];

  constructor(
    private env: Env,
    private to: Hears,
  ) {
    this.start();
  }

  start(): void {
    const win = this.env.doc.defaultView;
    if (!win || this.stops.length) return;
    const hear = <T extends Event>(type: string, fn: (e: T) => void): void => {
      const heard = (e: Event): void => void (isOurs(e) || fn(e as T));
      win.addEventListener(type, heard, true);
      this.stops.push(() => win.removeEventListener(type, heard, true));
    };
    hear<KeyboardEvent>('keydown', (e) => {
      if (HELD.includes(e.key) || this.to.keeps(e)) return;
      this.to.heard(e);
      const menu = this.to.unseen();
      if (!e.repeat) this.to.next(e.key === 'Escape');
      if (menu?.contains(e.target as Node | null)) this.instead(e, menu);
    });
    hear('mousedown', (e) => (this.to.heard(e), this.to.next(!inMenu(e.target))));
    hear('focusin', (e) => inMenu(e.target) && this.to.focused());
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
  }

  /** The key is pressed on the page, and not in the menu. */
  private instead(e: KeyboardEvent, menu: HTMLElement): void {
    const { doc } = this.env;
    e.preventDefault();
    e.stopImmediatePropagation();
    const at = doc.activeElement as HTMLElement | null;
    if (menu.contains(at)) at!.blur();
    pressOnPage(doc, e);
  }
}
