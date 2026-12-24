/**
 * Gmail's own label menu, worked out of sight. Whoever needs it (a label
 * put on or taken off: act/label.ts; the labels read: labels.ts) asks for it
 * at every look with the button it belongs to, gets it once it is up, and
 * says when it is done with it. This file opens it, keeps it from being
 * seen, closes it, and sees to one that comes up when nobody wants it any
 * more.
 *
 * What it goes by, looked up on real Gmail:
 * - The menu comes where the user sees it, 22 to 36ms after the button was
 *   pressed, and its filter box takes the focus by itself. Out of sight by
 *   visibility:hidden Gmail works with it all the same, and nothing in it
 *   can take the focus (live, also in the structure in use, which fills a
 *   label's bundle that way). So the user's focus never moves: what is
 *   typed goes where it went, and a syllable that is being put together
 *   (Korean) is not broken.
 * - It closes at Escape in its own filter box, nowhere else, and only while
 *   that box has the focus. For that one step the menu is there without
 *   being drawn (opacity 0), and the focus is given back in the same step
 *   (press.ts). While a syllable is being put together even that would
 *   break it: then the menu is hidden the way Gmail hides it (display:none),
 *   as it is when Escape did nothing (Gmail at times has no hold on it any
 *   more, Q330).
 * - Hidden that way Gmail may count it as open still: the next press on its
 *   button then only closes it, and one more opens it.
 * - It may come up late, or come back for a moment after it was closed. For
 *   a while after it was done with (LATE_MS) one that comes is closed again
 *   and is not seen.
 *
 * A menu the user opened with Gmail's own button is the user's: it is seen
 * as ever, and nothing is done with the menu until it is closed (`taken`).
 * The mouse going down anywhere ends the while in which one that comes up is
 * taken for ours: it may be on that button.
 */
import { filterBox, LABEL_MENU, labelMenu, OUR_NOTICE } from './dom';
import type { Env } from './env';
import { escape, press } from './press';

/** The attribute on the page's root element while Gmail's label menu is ours: "hidden", or "shut" for the step in which it is closed. */
export const VEIL = 'data-tidings-menu';
/** The attribute on the page's root element while Gmail's notices are kept out of sight. */
export const QUIET = 'data-tidings-quiet';
const STYLE_ID = 'tidings-menu';

/** How long after it was done with a menu that comes up is still ours. */
export const LATE_MS = 2_000;
/** A press on the button that brought no menu is made once more after this long. Sooner where Gmail may have counted the one before as open. */
export const AGAIN_MS = 1_500;
export const SOON_AGAIN_MS = 250;
/** How often it is looked for while it is on its way. */
export const PEEK_MS = 15;
/** How long Gmail gets to close it by itself after a label was picked in it. */
export const CLOSE_MS = 300;

export const menuCss = (): string => `
html[${VEIL}="hidden"] > ${LABEL_MENU} { visibility: hidden !important; pointer-events: none !important; }
html[${VEIL}="shut"] > ${LABEL_MENU} { visibility: visible !important; opacity: 0 !important; pointer-events: none !important; }
html[${QUIET}] div.b8.UC:not([${OUR_NOTICE}]) { visibility: hidden !important; }
`;

export class LabelMenu {
  /** 'open': someone is working with it. 'over': nobody is, and one may still come up. Null: whatever is up is the user's. */
  private use: 'open' | 'over' | null = null;
  /** What it was opened for: the button that was pressed, and the mail it was for then. None: the button has yet to be pressed. */
  private at: { button: HTMLElement; mail: string; since: number } | null = null;
  /** It was asked for since the last look. */
  private asked = false;
  /** Gmail may count it as open, though it is hidden. */
  private held = false;
  /** 'over': one that is up is closed from this moment on, and none is waited for after `until`. */
  private from = 0;
  private until = 0;
  /** A syllable is being put together. */
  private composing = false;
  private peek: (() => void) | null = null;
  private unlisten: (() => void) | null = null;

  /** `look`: look at Gmail now. */
  constructor(
    private env: Env,
    private look: () => void,
  ) {}

  /** To be called before anything else here: our style sheet is on the page, and we hear what the user does. */
  start(): void {
    const { doc } = this.env;
    if (!doc.getElementById(STYLE_ID)) {
      const st = doc.createElement('style');
      st.id = STYLE_ID;
      st.textContent = menuCss();
      (doc.head ?? doc.documentElement).append(st);
    }
    const win = doc.defaultView;
    if (!win) return;
    const down = (): void => {
      if (this.use === 'over') this.lift();
    };
    const syllable = (e: Event): void => void (this.composing = e.type === 'compositionstart');
    win.addEventListener('pointerdown', down, true);
    for (const type of ['compositionstart', 'compositionend']) win.addEventListener(type, syllable, true);
    this.unlisten = () => {
      win.removeEventListener('pointerdown', down, true);
      for (const type of ['compositionstart', 'compositionend']) win.removeEventListener(type, syllable, true);
    };
  }

  /** Gmail's page is as it was without us, with no menu of our making up. */
  stop(): void {
    if (this.use) this.lift();
    this.unlisten?.();
    this.unlisten = null;
    this.quiet(false);
    this.env.doc.getElementById(STYLE_ID)?.remove();
  }

  /** Gmail's notices are not seen (`on`), or are seen again. */
  quiet(on: boolean): void {
    const root = this.env.doc.documentElement;
    if (on) root.setAttribute(QUIET, '');
    else root.removeAttribute(QUIET);
  }

  // ---- for those who work with it ----

  /** The user has it open: it is waited for. */
  taken(): boolean {
    return !this.use && this.up() !== null;
  }

  /** It is up. */
  up(): HTMLElement | null {
    return labelMenu(this.env.doc);
  }

  /**
   * The menu that `button` opens, once it is up. To be asked for at every
   * look for as long as it is needed. `mail`: what it is for. One that was
   * opened for other mail is closed first: what it says, and what a press
   * in it does, is for that.
   */
  open(button: HTMLElement, mail: string): HTMLElement | null {
    this.asked = true;
    this.use = 'open';
    this.veil('hidden');
    const now = this.env.now();
    if (this.at && (this.at.button !== button || this.at.mail !== mail)) this.at = null;
    const menu = this.up();
    if (menu && this.at) {
      this.held = false;
      return menu;
    }
    if (menu) this.shut();
    if (!this.at || now - this.at.since >= (this.held ? SOON_AGAIN_MS : AGAIN_MS)) {
      // (Pressed a second time: whatever was held open is closed by now.)
      if (this.at) this.held = false;
      this.at = { button, mail, since: now };
      press(button);
    }
    this.soon();
    return null;
  }

  /** It is closed, to be opened afresh when it is asked for again: what it says is old, or it was for other mail. */
  again(): void {
    if (this.use !== 'open') return;
    if (this.up()) this.shut();
    this.at = null;
  }

  /** It is done with, and closed. `ms`: Gmail closes it by itself, and gets this long for it. */
  close(ms = 0): void {
    if (this.use !== 'open') return;
    this.use = 'over';
    this.at = null;
    this.from = this.env.now() + ms;
    this.until = this.from + LATE_MS;
    this.tend();
  }

  /** Look again very soon, not only when the time for that has come. */
  soon(ms = PEEK_MS): void {
    if (this.peek) return;
    this.peek = this.env.after(ms, () => {
      this.peek = null;
      this.look();
    });
  }

  // ---- for the loop ----

  /** There is still something to see to. */
  get busy(): boolean {
    return this.use !== null;
  }

  /** At every look, before anything else: one nobody wants any more is closed, and seen to until none can come up. */
  tend(): void {
    if (this.use === 'open') {
      if (!this.asked) this.close();
      this.asked = false;
    }
    if (this.use !== 'over') return;
    const now = this.env.now();
    if (now < this.from) return;
    if (this.up()) {
      this.shut();
      this.until = now + LATE_MS;
    } else if (now >= this.until) this.lift();
  }

  private lift(): void {
    if (this.up()) this.shut();
    this.use = this.at = null;
    this.asked = false;
    this.peek?.();
    this.peek = null;
    this.veil(null);
  }

  private shut(): void {
    const menu = this.up()!;
    const box = filterBox(menu);
    if (box && !this.composing) {
      this.veil('shut');
      escape(box);
      this.veil('hidden');
    }
    if (menu.style.display === 'none') return;
    menu.style.setProperty('display', 'none');
    this.held = true;
  }

  private veil(how: 'hidden' | 'shut' | null): void {
    const root = this.env.doc.documentElement;
    if (how === null) root.removeAttribute(VEIL);
    else if (root.getAttribute(VEIL) !== how) root.setAttribute(VEIL, how);
  }
}
