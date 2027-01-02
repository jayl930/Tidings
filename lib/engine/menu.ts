/**
 * Gmail's own label menu, worked out of sight. Whoever needs it (a label
 * put on or taken off: act/label.ts; the labels read: labels.ts) asks for it
 * at every look with the button it belongs to, gets it once it is up, and
 * says when it is done with it. This file opens it, keeps it from being
 * seen, and closes it.
 *
 * The rule: nothing Gmail wrote on its menu is ever written over. A menu we
 * are done with is put away: it has a mark of ours (AWAY in dom.ts) that
 * keeps it out of sight for as long as it stands on the page, or may come
 * back. The mark goes in the step in which the menu's button is pressed, by
 * us or by the user.
 *
 * What that goes by, looked up on real Gmail (2026-12-25, where nothing else
 * is said):
 * - The menu comes where the user sees it, 12 to 36ms after its button was
 *   pressed, and its filter box takes the focus by itself. Out of sight by
 *   visibility:hidden Gmail works with it all the same, and nothing in it
 *   can take the focus. So the user's focus never moves: what is typed goes
 *   where it went, and a syllable that is being put together (Korean) is not
 *   broken.
 * - The button says whether Gmail counts the menu as open (`menuSays` in
 *   dom.ts), and says it anew within the press. Pressed while the menu is
 *   open, it closes it.
 * - The menu closes at Escape in its own filter box, nowhere else, and only
 *   while that box has the focus. For that one step the menu is there
 *   without being drawn (opacity 0), and the focus is given back in the same
 *   step (press.ts).
 * - Closed for the first time, a menu comes back on show by itself 65 to
 *   100ms later, while its button says "closed". In the list that happens
 *   once in the life of the page, in the reader once with every email. No
 *   Escape takes that one away, and nothing in it does anything. The next
 *   press on its button opens it as usual. (Now and then Gmail lets go of a
 *   menu at the Escape itself, and it does not even go: Q330.)
 * - Such a menu must not be hidden the way Gmail does it (display:none).
 *   Gmail has it on show already and writes nothing as it opens it: the menu
 *   was open and not to be seen, the next press closed it, and a label came
 *   1.8s late, with the third.
 *
 * What a menu says that stood there already as its button was pressed is how
 * the mail before stands. A press on a label turns it over, so it has to be
 * known that the menu was drawn for the mail at hand:
 * - Its rows are others, or one of them says something else: it was.
 * - It is the one this button opened before, and the button says "open" since
 *   the press: it was, within the press (live round 13: its ticks are right
 *   as soon as the mouse has gone down). Mail that stands just as the mail
 *   before did is no reason to open it twice.
 * - Where the button says nothing, or the menu was only on its way back as it
 *   was pressed: after DRAWN_MS, if it was for the same mail before. If it was
 *   for other mail it is closed and opened once more: closed, it is off the
 *   page, and what comes up then was drawn for that press.
 *
 * What became of a press is read off the button:
 * - It says "closed" still, a few frames later: Gmail did not take it. It is
 *   made again (LOST_MS), at longer and longer intervals.
 * - The button says that it cannot be pressed: it is not, until it says
 *   otherwise (act/ready.ts).
 * - It says "open" and nothing is there: the menu is on its way, however
 *   long that takes. No press until it is up.
 * - It said "open" before the press: Gmail counts a menu of ours as open. It
 *   had to be left like that while a syllable was being put together, which
 *   the Escape would have broken off. It is closed first, by the key or by
 *   the button, and opened in the same step.
 *
 * A menu the user opened with Gmail's own button is the user's: it is seen
 * as ever, and nothing is done with the menu until it is closed (`taken`).
 * It may be one that is put away, or in our hands at that very moment: as
 * the mouse goes down on the button ours is closed, and the mark goes,
 * before Gmail hears of it. Where a key of Gmail's opened it, its button
 * tells (`others`). Closed by them, it comes back like ours, and no Escape and
 * no press beside it takes it away: so it is put away in the same way, from
 * the first key or press while it is up (`closing`).
 * Move to, whose menu looks much the same, is the user's too: it is never
 * hidden here, takes the focus as it always does, and is waited for: a press
 * on the Labels button would close it, also in the moment between the user's
 * key and the menu (19ms).
 */
import type { ThreadId } from '../core/types';
import { inView, isOf } from './came';
import { AWAY, filterBox, itemCheck, LABEL_MENU, labelButtonAt, labelButtons, labelItems, labelMenu, labelMenus, listLabels, mainView, menuSays, menusOf, moveMenu, OUR_NOTICE, readerLabels, stands } from './dom';
import type { Env } from './env';
import { enter, escape, isOurs, press } from './press';
import { Ready } from './act/ready';
import { MenuWatch } from './menuWatch';

/** The attribute on the page's root element while Gmail's label menu is ours: "hidden", or "shut" for the step in which it is closed. */
export const VEIL = 'data-tidings-menu';
/** The attribute on the page's root element while Gmail's notices are kept out of sight. */
export const QUIET = 'data-tidings-quiet';
/** The attribute there while a menu of Gmail's is on its way that our screen puts in another place than Gmail does (act/gmails.ts). "corner": it is kept from standing where Gmail has it until then. */
export const PLACING = 'data-tidings-placing';
/**
 * The attribute on that menu while it is where our screen wants it. Gmail writes its own place on it again when it likes
 * to, and a frame with that one on it is never to be seen: so the style sheet holds it at ours, whatever is written on it.
 */
export const PUT = 'data-tidings-put';
/** The attribute there while the menu under Gmail's More is worked out of sight (act/starMenu.ts). */
export const UNSEEN = 'data-tidings-unseen';
const STYLE_ID = 'tidings-menu';

/** How long after we were done with it a menu may still come up, or come back. */
export const LATE_MS = 2_000;
/** The button goes on saying "closed" after a press: it is pressed again this long after it, twice, and from then on each time twice as long after the one before. */
export const LOST_MS = 50;
/**
 * A menu that is not known to have been drawn for the press: for this long it
 * may still say how things stood before. (In plain Gmail any menu was open 11
 * to 36ms after the press.)
 */
export const DRAWN_MS = 60;
/** The same where the menu that stands there is not known to be this button's: the right one may yet come. */
export const OTHER_MS = 250;
/** Should a button not say how its menu stands: a press that brought none is made once more after this long. */
export const AGAIN_MS = 1_500;
/** After the user's key for Move to, and after their mouse, a menu of Gmail's may be on its way for this long. */
export const THEIRS_MS = 60;
/** How long Gmail gets to close it by itself after a label was picked in it. */
export const CLOSE_MS = 300;

export const menuCss = (): string => `
html[${VEIL}="hidden"] > ${LABEL_MENU}, div.J-M[${AWAY}] { visibility: hidden !important; pointer-events: none !important; }
html[${VEIL}="shut"] > ${LABEL_MENU} { visibility: visible !important; opacity: 0 !important; pointer-events: none !important; }
html[${UNSEEN}] > body > div[role="menu"] { visibility: hidden !important; pointer-events: none !important; }
html[${PLACING}] > body > div[role="menu"] { opacity: 0 !important; }
html[${PLACING}="corner"] > body > div[role="menu"]:not([${PUT}]) { left: 0 !important; top: 0 !important; }
body > div[role="menu"][${PUT}] { left: var(--tidings-left) !important; top: var(--tidings-top) !important; }
html[${QUIET}] div.b8.UC:not([${OUR_NOTICE}]) { visibility: hidden !important; }
`;

/** What a menu says: its rows, and how each of them stands. */
type Says = readonly unknown[];
const saysOf = (menu: HTMLElement): Says => labelItems(menu).flatMap((e) => [e, itemCheck(e)]);
const same = (a: Says, b: Says): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** The last press on a button of Gmail's that opens the menu. */
interface Pressed {
  button: HTMLElement;
  /** The mail it was for. */
  mail: string;
  since: number;
  /** How often it was pressed for that mail by now. */
  tries: number;
  /** The label menus on the page then: what one said that stood there, or may come back by itself. Null: it was closed. */
  before: ReadonlyMap<HTMLElement, Says | null>;
  /** Those of them that stood there. */
  stood: ReadonlySet<HTMLElement>;
  /** The one that came of it, once it did. */
  menu: HTMLElement | null;
}

/** Its button was pressed, and says that a menu comes of it, or says nothing: none is there yet. */
const onItsWay = (at: Pressed): boolean => !at.menu && menuSays(at.button) !== 'closed';

/** A menu that is put away. */
interface Put {
  /** The button that opened it. */
  button: HTMLElement;
  /** Gmail closes it by itself until then. After that it is closed here. */
  from: number;
  /** After that it does not come back any more. */
  until: number;
  /** What it said when it was closed. Null: Gmail may still count it as open. */
  closed: Says | null;
  /** Since when the user's mouse is on its button: it is in sight, and theirs if that opens it. */
  lent: number | null;
}

export class LabelMenu {
  /** 'open': someone is working with it. 'over': nobody is, and what the last press opened has yet to come up. */
  private use: 'open' | 'over' | null = null;
  private at: Pressed | null = null;
  /** A press that was let go of before its menu was there, while its button says that it is on its way: it is seen to as it comes. */
  private coming: Pressed | null = null;
  /** It was asked for since the last look. */
  private asked = false;
  /** 'over': none is waited for after this. */
  private until = 0;
  private put = new Map<HTMLElement, Put>();
  /** The menu each button opened last, and the mail each menu was opened for last. */
  private its = new WeakMap<HTMLElement, HTMLElement>();
  private mail = new WeakMap<HTMLElement, string>();
  /** A Labels button somebody else opened: since when it says so, and whether that was seen to. */
  private theirs: { button: HTMLElement; since: number; met: boolean } | null = null;
  /** A syllable is being put together. */
  private composing = false;
  /** When the user last did something that may bring a menu of Gmail's. */
  private hand = -Infinity;
  /** The end of waiting for the user to close a label menu of their own. */
  private waits: (() => void) | null = null;
  /** While something is waited for. (Its buttons say whether it is open, and the reader's stands in none of the views that are watched.) */
  private watch: MenuWatch;
  private unlisten: (() => void) | null = null;
  /** Whether its button can be pressed. */
  private ready: Ready;

  /** `look`: look at Gmail now. */
  constructor(
    private env: Env,
    private look: () => void,
  ) {
    this.ready = new Ready(env, look);
    this.watch = new MenuWatch(env, look, () => labelButtons(env.doc));
  }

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
    const mouse = (e: Event): void => {
      if (isOurs(e)) return;
      if (e.type !== 'mouseup') this.hand = this.env.now();
      if (e.type === 'mousedown') this.closing(e);
      const button = labelButtonAt(e.target as Element | null);
      if (button) this.lend(button);
    };
    const key = (e: KeyboardEvent): void => {
      if (!isOurs(e)) this.closing(e);
      const at = e.composedPath()[0] as Element | undefined;
      if (e.ctrlKey || e.metaKey || e.altKey || at?.matches?.('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'v') this.hand = this.env.now();
      // (Gmail's own key for the label menu, or a key on its button: `others` sees what came of it.)
      if ((this.use || this.put.size) && (e.key === 'l' || labelButtonAt(at ?? null))) this.soon();
    };
    const syllable = (e: Event): void => {
      this.composing = e.type === 'compositionstart';
      if (!this.composing && this.put.size) this.soon(0);
    };
    const heard: [string, (e: never) => void][] = [
      ...['pointerdown', 'mousedown', 'mouseup'].map((type): [string, (e: never) => void] => [type, mouse]),
      ...['compositionstart', 'compositionend'].map((type): [string, (e: never) => void] => [type, syllable]),
      ['keydown', key],
    ];
    for (const [type, fn] of heard) win.addEventListener(type, fn as EventListener, true);
    this.unlisten = () => {
      for (const [type, fn] of heard) win.removeEventListener(type, fn as EventListener, true);
    };
  }

  /** Gmail's page is as it was without us, with no menu of our making in sight. */
  stop(): void {
    if (this.use) this.end();
    this.ready.stop();
    for (const [menu, p] of this.put) {
      this.shut(menu, p);
      menu.removeAttribute(AWAY);
      if (!stands(menu) && this.env.now() >= p.until) continue;
      // (It stands there, or will: out of sight without our style sheet, until its button opens it.)
      menu.style.setProperty('visibility', 'hidden');
      const free = this.env.attr(p.button, 'aria-expanded', () => {
        free();
        if (menu.style.visibility === 'hidden') menu.style.removeProperty('visibility');
      });
    }
    this.put.clear();
    this.theirs = null;
    this.waits?.();
    this.waits = null;
    this.watch.stop();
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

  /**
   * The user has it open, or is in Move to: that is waited for. One that
   * merely stands there, as the user's own does too once it was closed, is
   * not: every Labels button says "closed", and nobody would ever take it
   * away. (It may even have the focus.)
   */
  taken(): boolean {
    const { doc } = this.env;
    const since = this.env.now() - this.hand;
    if (since < THEIRS_MS) {
      this.soon(THEIRS_MS - since);
      return true;
    }
    if (moveMenu(doc)?.contains(doc.activeElement)) return true;
    return !this.use && !!labelMenu(doc) && labelButtons(doc).some((b) => menuSays(b) !== 'closed');
  }

  /** The menu that was asked for last, while it is up and says how that mail stands. */
  up(): HTMLElement | null {
    const { at } = this;
    if (!at || menuSays(at.button) === 'closed') return null;
    at.menu ??= this.come(at);
    return at.menu && stands(at.menu) ? at.menu : null;
  }

  /**
   * The menu that `button` opens, once it is up. To be asked for at every
   * look for as long as it is needed. `ids`: the mail it is for. One that
   * was opened for other mail is closed first: what it says, and what a
   * press in it does, is for that.
   */
  open(button: HTMLElement, ids: readonly ThreadId[]): HTMLElement | null {
    const mail = [...ids].sort().join(' ');
    this.asked = true;
    this.use = 'open';
    this.veil('hidden');
    if (this.at && (this.at.button !== button || this.at.mail !== mail)) this.leave();
    const menu = this.up();
    if (menu) return menu;
    if (this.due() <= 0 && this.ready.can(button, 0)) {
      // (It may come within the press.)
      this.soon();
      this.push(button, mail);
    }
    this.soon(this.next());
    return null;
  }

  /** It is closed, to be opened afresh when it is asked for again: what it says is old, or it was for other mail. */
  again(): void {
    if (this.use === 'open') this.leave();
  }

  /** It is done with, and closed. `ms`: Gmail closes it by itself, and gets this long for it. */
  close(ms = 0): void {
    if (this.use !== 'open') return;
    const { at } = this;
    this.leave(ms);
    // (A label was picked in it: what it says now is from before that.)
    if (ms && at?.menu) this.mail.delete(at.menu);
    // (It is not there yet, or one is not that was asked for before it: that is seen to as it comes.)
    const late = at && onItsWay(at) ? at : this.coming;
    if (!late || !onItsWay(late)) return this.lift();
    this.coming = null;
    this.at = late;
    this.use = 'over';
    this.until = this.env.now() + LATE_MS;
  }

  /** What the user did last was asked of us, and no menu of Gmail's comes of it: nothing is waited for. (Our own v waited 60ms for the menu of Gmail's v.) */
  notTheirs(): void {
    this.hand = -Infinity;
  }

  /** Look again as soon as a menu or its button says something else, and in `ms` at the latest. */
  soon(ms?: number): void {
    this.watch.soon(ms);
  }

  // ---- for the loop ----

  /** There is still something to see to. (Not for a menu that merely stands there, put away.) */
  get busy(): boolean {
    const now = this.env.now();
    return this.use !== null || this.theirs?.met === false || [...this.put.values()].some((p) => now < p.until || p.lent !== null);
  }

  /** At every look, before anything else. */
  tend(): void {
    if (this.use === 'open') {
      if (!this.asked) this.close();
      this.asked = false;
    }
    if (this.use === 'over') this.late(this.at!);
    this.others();
    for (const [menu, p] of [...this.put]) this.mind(menu, p);
  }

  // ---- the press, and what comes of it ----

  /** The menu this press brought. */
  private come(at: Pressed): HTMLElement | null {
    const long = this.env.now() - at.since >= DRAWN_MS;
    const open = menuSays(at.button) === 'open';
    const menu = labelMenus(this.env.doc).find((m) => {
      if (!stands(m)) return false;
      const was = at.before.get(m);
      if (!was || !same(was, saysOf(m))) return true;
      // (With words in its filter box it shows what was looked for then, and not all there is.)
      if (this.its.get(at.button) !== m || filterBox(m)?.value) return false;
      return (open && at.stood.has(m)) || (long && this.mail.get(m) === at.mail);
    });
    if (!menu) return null;
    this.show(menu);
    this.its.set(at.button, menu);
    this.mail.set(menu, at.mail);
    return menu;
  }

  /** No menu is up: in so long the button is to be pressed, for the first time or once more. 0 or less: now. */
  private due(): number {
    const { at } = this;
    if (!at || at.menu) return 0;
    const ms = this.env.now() - at.since;
    const says = menuSays(at.button);
    if (says === null) return AGAIN_MS - ms;
    if (says === 'closed') return LOST_MS * 2 ** Math.max(0, at.tries - 2) - ms;
    // It is on its way. Or it is one that stands there, and nothing shows that it was drawn anew.
    const old = labelMenus(this.env.doc).filter((m) => stands(m) && at.before.get(m));
    const own = this.its.get(at.button);
    return old.length ? (own && old.includes(own) ? DRAWN_MS : OTHER_MS) * 2 ** (at.tries - 1) - ms : Infinity;
  }

  /** In so long there is something to be done about it, should nothing tell of it before: what stands there counts as drawn for the press (`come`), or the button is pressed again. */
  private next(): number {
    const { at } = this;
    if (!at) return Infinity;
    return Math.min(...[DRAWN_MS - (this.env.now() - at.since), this.due()].filter((ms) => ms > 0), Infinity);
  }

  private push(button: HTMLElement, mail: string): void {
    const own = this.its.get(button);
    if (menuSays(button) === 'open') {
      if (own) this.key(own);
      if (menuSays(button) === 'open') press(button);
    }
    const all = labelMenus(this.env.doc);
    const before = new Map(all.map((m) => [m, stands(m) || this.put.has(m) ? saysOf(m) : null]));
    const stood = new Set(all.filter(stands));
    if (own) this.show(own);
    // (Whatever was on its way for this button is what comes of this press.)
    if (this.coming?.button === button) this.coming = null;
    press(button);
    this.at = { button, mail, since: this.env.now(), tries: (this.at?.tries ?? 0) + 1, before, stood, menu: null };
  }

  /** What the button was pressed for is over: the menu it opens is put away. (Also one that came and was closed by Gmail between two looks: it will be back.) */
  private leave(ms = 0): void {
    const { at } = this;
    this.at = null;
    if (!at) return;
    for (const m of labelMenus(this.env.doc)) if (!at.before.has(m)) this.its.set(at.button, m);
    const known = at.menu ?? this.its.get(at.button);
    // (Closed before it was up, and the button is new: it may be any that is not on show, and comes back as one does that was up.)
    const may = menuSays(at.button) === 'closed' ? [...at.before.keys()].filter((m) => !stands(m) && !this.put.has(m)) : [];
    for (const menu of known ? [known] : may) this.away(menu, at.button, ms);
    // (What it says as it comes is for whatever is ticked by then: for nobody who asks again.)
    if (onItsWay(at)) this.coming = { ...at, mail: '' };
  }

  /** Nobody works with it any more, and what the last press opened has yet to come up: that is put away as it does. */
  private late(at: Pressed): void {
    if (!this.up() && menuSays(at.button) !== 'closed' && this.env.now() < this.until) return;
    this.leave();
    this.lift();
  }

  /** Nothing is in our hands any more. */
  private lift(): void {
    this.use = null;
    this.at = this.coming = null;
    this.asked = false;
    this.veil(null);
  }

  /** The same, at whatever point it is: a menu on its way does not come any more. */
  private end(): void {
    const pressed = [this.at, this.coming];
    this.leave();
    this.lift();
    for (const at of pressed) if (at?.button.isConnected && menuSays(at.button) === 'open') press(at.button);
  }

  // ---- the menus that are put away ----

  /** Out of sight from now on, and closed, now or in `ms`. */
  private away(menu: HTMLElement, button: HTMLElement, ms = 0): void {
    const from = this.env.now() + ms;
    const p: Put = { button, from, until: from + LATE_MS, closed: null, lent: null };
    menu.setAttribute(AWAY, '');
    this.put.set(menu, p);
    this.mind(menu, p);
  }

  /** It is not put away any more. */
  private show(menu: HTMLElement): void {
    menu.removeAttribute(AWAY);
    this.put.delete(menu);
  }

  /** It is seen to that it is closed, and that it has our mark no longer than it needs one. */
  private mind(menu: HTMLElement, p: Put): void {
    const now = this.env.now();
    if (p.lent !== null) {
      if (menuSays(p.button) === 'open') return this.show(menu);
      if (now - p.lent < THEIRS_MS) return this.soon(p.lent + THEIRS_MS - now);
      p.lent = null;
      menu.setAttribute(AWAY, '');
    }
    if (!menu.isConnected || (!stands(menu) && now >= p.until)) return this.show(menu);
    if (p.closed) return;
    const told = now >= p.from && stands(menu) && menuSays(p.button) !== 'closed' && this.key(menu);
    // (A button that says nothing, or that went off the page: the key will have done it.)
    const says = p.button.isConnected ? menuSays(p.button) : null;
    if (says === 'closed' || (says === null && told)) p.closed = saysOf(menu);
  }

  /** Gmail closes it now, by the key or by its button. */
  private shut(menu: HTMLElement, p: Put): void {
    if (!p.closed && stands(menu) && menuSays(p.button) !== 'closed') this.key(menu);
    if (!p.closed && p.button.isConnected && menuSays(p.button) === 'open') press(p.button);
    p.closed ??= saysOf(menu);
  }

  /** Escape in its filter box. False: not now, for a syllable is being put together, and the focus would be gone from it for a step. */
  private key(menu: HTMLElement): boolean {
    const box = filterBox(menu);
    if (!box || this.composing) return false;
    const was = this.env.doc.documentElement.getAttribute(VEIL);
    this.veil('shut');
    escape(box);
    this.veil(was);
    return true;
  }

  // ---- the user's own ----

  /** The user's mouse is on this button: what we have open is closed, for their press to open it, and what is put away is in sight for it. */
  private lend(button: HTMLElement): void {
    if (this.use) this.end();
    const menu = this.its.get(button);
    const p = menu && this.put.get(menu);
    if (p) {
      this.shut(menu, p);
      p.lent = this.env.now();
      menu.removeAttribute(AWAY);
      this.soon(THEIRS_MS);
    } else if (this.put.size) this.soon();
  }

  /**
   * The user has a label menu of their own up, and presses this: once Gmail
   * has closed it, it is put away. An Escape, and the mouse beside it, are
   * there to be rid of it, whatever Gmail makes of them (one that came back is
   * closed for Gmail already). The one beside the menu of a row is Gmail's.
   */
  private closing(e: Event): void {
    const { doc } = this.env;
    const menu = this.use ? null : labelMenu(doc);
    if (!menu || menusOf(doc).some((m) => isOf(m, 'row') && inView(m))) return;
    const view = mainView(doc);
    const button = labelButtons(doc).find((b) => menuSays(b) === 'open') ?? readerLabels(doc) ?? (view && listLabels(view));
    if (!button) return;
    this.waits?.();
    const away = (): void => {
      this.waits?.();
      this.waits = null;
      if (this.use || this.put.has(menu) || menuSays(button) === 'open') return;
      this.its.set(button, menu);
      this.away(menu, button);
      this.soon(0);
    };
    const stops = [this.env.attr(menu, 'style', () => stands(menu) || away())];
    const rid = e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' && !(e as KeyboardEvent).isComposing : !e.composedPath().includes(menu) && !labelButtonAt(e.target as Element | null);
    if (rid) stops.push(this.env.after(0, away));
    this.waits = () => stops.forEach((stop) => stop());
  }

  /**
   * A Labels button says "open", and it was not us: the user opened a menu
   * by a key of Gmail's, or with a button we never pressed. It may be one
   * that is put away: the one that button opened before, or the one that was
   * drawn anew. With no such sign, and with nothing in sight, it is among
   * those that stand there.
   */
  private others(): void {
    const { doc } = this.env;
    const ours = (b: HTMLElement): boolean => this.at?.button === b || [...this.put.values()].some((p) => p.button === b && !p.closed);
    const button = this.use !== 'open' && (this.use || this.put.size) ? labelButtons(doc).find((b) => menuSays(b) === 'open' && !ours(b)) : undefined;
    if (!button) return void (this.theirs = null);
    if (this.theirs?.button !== button) this.theirs = { button, since: this.env.now(), met: false };
    if (this.theirs.met) return;
    if (this.use) this.lift();
    const sure = [...this.put].filter(([m, p]) => this.its.get(button) === m || (stands(m) && p.closed && !same(p.closed, saysOf(m))));
    const left = this.theirs.since + DRAWN_MS - this.env.now();
    const guess = !labelMenu(doc) && left <= 0;
    for (const [m] of sure.length || !guess ? sure : this.put) {
      this.show(m);
      // (Gmail gave its filter box the focus while that could not take it.)
      if (stands(m)) enter(filterBox(m)!);
    }
    this.theirs.met = sure.length > 0 || !!labelMenu(doc);
    if (!this.theirs.met) this.soon(left > 0 ? left : undefined);
  }

  private veil(how: string | null): void {
    const root = this.env.doc.documentElement;
    if (how === null) root.removeAttribute(VEIL);
    else if (root.getAttribute(VEIL) !== how) root.setAttribute(VEIL, how);
  }
}
