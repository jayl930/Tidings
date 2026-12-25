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
 *   (press.ts). Gmail heard that key: a menu that is still up after it is
 *   one Gmail has let go of (Q330), and is hidden the way Gmail hides it
 *   (display:none). While a syllable is being put together the key would
 *   break it: then the menu is hidden that way without it, and Gmail counts
 *   it as open. It is closed properly before it is needed again (`letGo`).
 * - It may come up late, or come back for a moment after it was closed. For
 *   a while after it was done with (LATE_MS) one that comes is closed again
 *   and is not seen.
 *
 * Its button opens it and closes it in turn, so a press is only as good as
 * what is known of the menu. On real Gmail it once came only with the third
 * press, 1.8s after the first (2026-12-25): the first was lost, or the
 * second closed what the first was about to open. What a press did is read
 * off the button, which says whether Gmail counts the menu as open
 * (`menuSays` in dom.ts):
 * - Open before the press and closed after it: the press closed it. It is
 *   pressed once more in the same step.
 * - Open since the press: the menu is on its way, however long that takes
 *   (the first one in a tab may have to be loaded). No press until it is up.
 * - Closed still, a few frames after the press: Gmail did not take it. It is
 *   made again at once (LOST_MS), once more after as long, and then at longer
 *   and longer intervals: should the button say something only later than we
 *   think, one of them leaves the menu time enough.
 * - A menu that is up and that its button calls closed is one that came back
 *   for a moment: nothing in it does anything. It is hidden, and the button
 *   is pressed.
 * That sign has yet to be seen on real Gmail. Without it, and where it is
 * found not to change, it goes by time alone: a press that brought no menu is
 * made again after AGAIN_MS, or after SOON_AGAIN_MS where Gmail may have
 * counted it as open before.
 *
 * A menu the user opened with Gmail's own button is the user's: it is seen
 * as ever, and nothing is done with the menu until it is closed (`taken`).
 * So is Move to, whose menu looks much the same: it is never hidden here,
 * takes the focus as it always does, and is waited for too: a press on the
 * Labels button would close it, also in the moment between the user's key and
 * the menu (19ms on real Gmail).
 * The mouse going down anywhere ends the while in which one that comes up is
 * taken for ours: it may be on that button.
 */
import { filterBox, LABEL_MENU, labelMenu, menuSays, moveMenu, OUR_NOTICE } from './dom';
import type { Env } from './env';
import { escape, press } from './press';

/** The attribute on the page's root element while Gmail's label menu is ours: "hidden", or "shut" for the step in which it is closed. */
export const VEIL = 'data-tidings-menu';
/** The attribute on the page's root element while Gmail's notices are kept out of sight. */
export const QUIET = 'data-tidings-quiet';
/** The attribute there while a menu of Gmail's is on its way that our screen puts in another place than Gmail does (act/gmails.ts). */
export const PLACING = 'data-tidings-placing';
const STYLE_ID = 'tidings-menu';

/** How long after it was done with a menu that comes up is still ours. */
export const LATE_MS = 2_000;
/** The button goes on saying "closed" after a press: it is pressed again this long after it, twice, and from then on each time twice as long after the one before. */
export const LOST_MS = 50;
/** The menu is up and its button says "closed": this long it may be that the button is slow to say. */
export const ASTRAY_MS = 60;
/** The button does not say: a press that brought no menu is made once more after this long. Sooner where Gmail may have counted the menu as open before it. */
export const AGAIN_MS = 1_500;
export const SOON_AGAIN_MS = 250;
/** After the user's key for Move to, and after their mouse, a menu of Gmail's may be on its way for this long. */
export const THEIRS_MS = 60;
/** How often it is looked for while it is on its way. */
export const PEEK_MS = 15;
/** How long Gmail gets to close it by itself after a label was picked in it. */
export const CLOSE_MS = 300;

export const menuCss = (): string => `
html[${VEIL}="hidden"] > ${LABEL_MENU} { visibility: hidden !important; pointer-events: none !important; }
html[${VEIL}="shut"] > ${LABEL_MENU} { visibility: visible !important; opacity: 0 !important; pointer-events: none !important; }
html[${PLACING}] > body > div[role="menu"] { opacity: 0 !important; }
html[${QUIET}] div.b8.UC:not([${OUR_NOTICE}]) { visibility: hidden !important; }
`;

/** The last press on a button of Gmail's that opens the menu. */
interface Pressed {
  button: HTMLElement;
  /** The mail it was for then. */
  mail: string;
  since: number;
  /** How often it was pressed for that mail by now. */
  tries: number;
  /** What the button said right before. */
  was: ReturnType<typeof menuSays>;
  /** Gmail may have counted the menu as open before: then this only closed it. (It matters where the button does not say.) */
  unsure: boolean;
  /** The menu was up since. */
  came: boolean;
  /** Since when it is up with its button calling it closed. */
  astray: number | null;
}

export class LabelMenu {
  /** 'open': someone is working with it. 'over': nobody is, and one may still come up. Null: whatever is up is the user's. */
  private use: 'open' | 'over' | null = null;
  /** What it was opened for. None: the button has yet to be pressed. */
  private at: Pressed | null = null;
  /** It was asked for since the last look. */
  private asked = false;
  /** Hidden by us without Gmail having heard an Escape: Gmail counts it as open. */
  private hid: HTMLElement | null = null;
  /** A press brought no menu so far: Gmail may count it as open, and it may still come. */
  private loose = false;
  /** Whether what a button says can be relied on: it was seen to say "open", or to say "closed" of a menu that was up. Null: neither yet. */
  private honest: boolean | null = null;
  /** 'over': one that is up is closed from this moment on, and none is waited for after `until`. */
  private from = 0;
  private until = 0;
  /** A syllable is being put together. */
  private composing = false;
  /** When the user last did something that may bring a menu of Gmail's. */
  private hand = -Infinity;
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
      this.hand = this.env.now();
      if (this.use === 'over') this.lift();
    };
    const key = (e: KeyboardEvent): void => {
      const typed = (e.composedPath()[0] as Element | undefined)?.matches?.('input, textarea, [contenteditable="true"]');
      if (e.key === 'v' && !typed && !e.ctrlKey && !e.metaKey && !e.altKey) this.hand = this.env.now();
    };
    const syllable = (e: Event): void => void (this.composing = e.type === 'compositionstart');
    win.addEventListener('pointerdown', down, true);
    win.addEventListener('keydown', key, true);
    for (const type of ['compositionstart', 'compositionend']) win.addEventListener(type, syllable, true);
    this.unlisten = () => {
      win.removeEventListener('pointerdown', down, true);
      win.removeEventListener('keydown', key, true);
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

  /** The user has it open, or is in Move to: that is waited for. (With the focus elsewhere nobody is: one that Gmail were to leave in the page some other way would keep every label waiting.) */
  taken(): boolean {
    const { doc } = this.env;
    if (this.env.now() - this.hand < THEIRS_MS) {
      this.soon();
      return true;
    }
    return (!this.use && this.up() !== null) || !!moveMenu(doc)?.contains(doc.activeElement);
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
    if (this.at && (this.at.button !== button || this.at.mail !== mail)) this.forget();
    const menu = this.up();
    if (menu && this.at && this.isIts(this.at)) {
      this.at.came = true;
      this.loose = false;
      return menu;
    }
    // (Up with the button calling it closed: a moment's patience, it may only be slow to say.)
    if (menu && this.at?.astray != null && this.env.now() - this.at.astray < ASTRAY_MS) {
      this.soon();
      return null;
    }
    if (menu) {
      this.shut(menu);
      this.at = null;
    }
    if (this.due()) this.push(button, mail);
    this.soon();
    return null;
  }

  /** The menu that is up is the one this press opened. Not one that came back for a moment after it was closed. */
  private isIts(at: Pressed): boolean {
    const says = menuSays(at.button);
    if (says === 'closed') this.honest ??= false;
    if (says !== 'closed' || !this.honest) {
      at.astray = null;
      return true;
    }
    at.astray ??= this.env.now();
    return false;
  }

  /** What a button says of its menu, where that can be relied on. */
  private says(button: HTMLElement): ReturnType<typeof menuSays> {
    const says = menuSays(button);
    if (says === 'open') this.honest = true;
    return this.honest === false ? null : says;
  }

  /** No menu is up: the button is to be pressed now, for the first time or once more. */
  private due(): boolean {
    const { at } = this;
    if (!at) return true;
    const ms = this.env.now() - at.since;
    const says = this.says(at.button);
    if (says === null) return ms >= (at.unsure ? SOON_AGAIN_MS : AGAIN_MS);
    if (says === 'open' && at.was !== 'open') return false;
    return ms >= LOST_MS * 2 ** Math.max(0, at.tries - 2);
  }

  private push(button: HTMLElement, mail: string): void {
    this.letGo();
    let was = this.says(button);
    press(button);
    if (was === 'open' && this.says(button) === 'closed') {
      was = 'closed';
      press(button);
    }
    this.at = { button, mail, since: this.env.now(), tries: (this.at?.tries ?? 0) + 1, was, unsure: this.loose || this.hid !== null, came: false, astray: null };
    // (Pressed: whatever was held open is closed by now.)
    this.loose = false;
    this.hid = null;
  }

  /** What the button was pressed for is over. */
  private forget(): void {
    if (this.at && !this.at.came && this.env.now() - this.at.since < AGAIN_MS) this.loose = true;
    this.at = null;
  }

  /** One that was hidden while Gmail counts it as open is closed properly, now that no syllable is being put together. */
  private letGo(): void {
    const menu = this.hid;
    if (!menu || this.composing) return;
    this.hid = null;
    this.veil('shut');
    menu.style.removeProperty('display');
    this.shut(menu);
  }

  /** It is closed, to be opened afresh when it is asked for again: what it says is old, or it was for other mail. */
  again(): void {
    if (this.use !== 'open') return;
    const menu = this.up();
    this.forget();
    if (menu) this.shut(menu);
  }

  /** It is done with, and closed. `ms`: Gmail closes it by itself, and gets this long for it. */
  close(ms = 0): void {
    if (this.use !== 'open') return;
    this.use = 'over';
    this.forget();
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
    const menu = this.up();
    if (menu) {
      this.shut(menu);
      this.until = now + LATE_MS;
    } else if (now >= this.until) this.lift();
  }

  private lift(): void {
    const menu = this.up();
    if (menu) this.shut(menu);
    this.forget();
    this.use = null;
    this.asked = false;
    this.peek?.();
    this.peek = null;
    this.veil(null);
  }

  private shut(menu: HTMLElement): void {
    const box = filterBox(menu);
    let heard = false;
    if (box && !this.composing) {
      this.veil('shut');
      heard = escape(box);
      this.veil('hidden');
    }
    this.loose = false;
    if (menu.style.display === 'none') return;
    menu.style.setProperty('display', 'none');
    if (!heard) this.hid = menu;
  }

  private veil(how: 'hidden' | 'shut' | null): void {
    const root = this.env.doc.documentElement;
    if (how === null) root.removeAttribute(VEIL);
    else if (root.getAttribute(VEIL) !== how) root.setAttribute(VEIL, how);
  }
}
