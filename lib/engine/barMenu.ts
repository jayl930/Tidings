/**
 * The menus of the toolbar over our list (bar.ts): the one at the arrow
 * beside the box, which says which rows to tick, More with nothing ticked,
 * and those at the right, which are about Gmail itself (the kinds of split,
 * the input tools). All are copies of Gmail's own, so that they look like Gmail's and
 * speak its language. Everything known about Gmail's markup for that is
 * here. What an entry does is the screen's to say (lib/screen/toolbar.ts).
 *
 * Gmail makes a menu when it is first opened (div.J-M with an entry in each
 * div.J-N[role=menuitem]), and keeps it in the page from then on: More's
 * right under body, the arrow's inside the toolbar itself (div.G-tF, live
 * 2026-12-25). Both places are looked in for either. So the first time ours is wanted, Gmail's is opened once,
 * out of sight, copied and closed: that takes a few hundredths of a second,
 * and from then on ours is there at once.
 *
 * - Only while Gmail's list is on show behind ours with nothing ticked in
 *   it: over anything else its toolbar is another one, or takes the press
 *   only later.
 * - The press lands on the arrow. Were Gmail to take it for one on the box,
 *   its rows would be ticked: that is looked at in the same step, and taken
 *   back, and Gmail's menu is not asked for again. Nothing can come in
 *   between, and ticks alone change no mail.
 * - The six choices are known by the mark Gmail has on each (selector), or
 *   by their order where there are six of them. In More the one entry that
 *   can be chosen marks all as read. A menu that is not as expected is not
 *   copied.
 * - Where Gmail's cannot be had, ours says the same in English.
 *
 * A menu at the right is Gmail's to work, whatever is in it (`openTheirs`):
 * - It is copied anew each time, for it says how Gmail stands at the moment.
 * - What is chosen in ours is pressed in Gmail's (`pick`): that is opened
 *   out of sight once more, and the entry at the same place with the same
 *   words is pressed. If there is none nothing is pressed.
 * - Ours stays inside the window, as Gmail's do: these buttons are at the
 *   end of the band. (Gmail's own place for it says nothing: its toolbar
 *   behind ours can be of another width.)
 * - Both want Gmail's list on show behind ours. With an email up it is not:
 *   whoever asks has the email closed first, and waits (`onceListed`).
 * - Where no menu comes that can be read, none of ours does. Both are in the
 *   page before they are first opened (live round 19). The one for the kinds of
 *   split stands inside the toolbar, and nothing in it says which kind is in
 *   use: so ours does not either. That of the input tools is of another make
 *   (ul.d-Na-JG-M with an entry in each li.d-Na-N): it is right under body, and
 *   neither it nor its entries have a role. Some of its entries are not on show.
 *
 * Ours carries a mark of its own (OUR_MENU), so that nobody takes it for
 * one of Gmail's.
 *
 * Which of the menus in Gmail's page is the one a press opened came.ts tells:
 * Gmail shows the same element again, and how it hides one that is closed is
 * not known. So nothing is written over on Gmail's: should one still stand
 * there as we are done with it, a mark of ours (SHUT) keeps it out of sight
 * until Gmail has closed it.
 */
import { bare } from './bare';
import { Came, inView, SURE_MS } from './came';
import { THEME } from './column';
import { isTicked, listToolbar, mainView, rowEls } from './dom';
import type { Env } from './env';
import { MenuWatch } from './menuWatch';
import { keepFocus, pick, press as down } from './press';

export type BarMenuOf = 'select' | 'more';
export const CHOICES = ['all', 'none', 'read', 'unread', 'starred', 'unstarred'] as const;
/** What an entry is for: which rows are ticked, or (in More) all of the list is marked as read. */
export type BarChoice = (typeof CHOICES)[number] | 'readAll';
/** An entry of a menu that is Gmail's alone to work: Gmail's button it is under, its place among those that can be chosen, and its words. */
export interface TheirChoice {
  button: HTMLElement;
  i: number;
  words: string;
}

/** The mark on a menu of ours. */
export const OUR_MENU = 'data-tidings-menu-own';
/** The attribute on the page's root element while Gmail's own menu is open for us to copy. */
const PEEK = 'data-tidings-peek';
/** The mark on an entry of ours: what it is for. */
const CHOICE = 'data-tidings-choice';
const STYLE_ID = 'tidings-bar-menu';
/** The mark on a menu of Gmail's we are done with, while Gmail closes it. And how long it gets for that, ms. */
const SHUT = 'data-tidings-shut';
const SHUT_MS = 300;
/** Gmail's menu of the input tools, and an entry of it. */
const TOOLS = 'ul.d-Na-JG-M';
const TOOL = 'li.d-Na-N';
/** The class Gmail has for the entry under the mouse or the keys: in its menus, and in that one. */
const LIT = 'J-N-JT';
const TOOL_LIT = 'd-Na-N-JW';
const lit = (it: Element, on: boolean): void => void it.classList.toggle(it.matches(TOOL) ? TOOL_LIT : LIT, on);

/** So long Gmail gets to bring its menu, ms. */
export const MENU_MS = 400;
/** So long Gmail gets to be back at its list after an email was closed, and so often it is looked for. */
export const LISTED_MS = 3_000;
const LIST_LOOK_MS = 10;

const ENGLISH: Record<BarMenuOf, readonly (readonly [BarChoice | null, string])[]> = {
  select: [['all', 'All'], ['none', 'None'], ['read', 'Read'], ['unread', 'Unread'], ['starred', 'Starred'], ['unstarred', 'Unstarred']],
  more: [['readAll', 'Mark all as read'], [null, 'Select messages to see more actions']],
};

/** (The colours of the card are for a menu that Gmail's style sheet does not reach: it has them itself.) */
export const barMenuCss = (): string => `
html[${PEEK}] > body > div[role="menu"]:not([${OUR_MENU}]), html[${PEEK}] > body > ${TOOLS}:not([${OUR_MENU}]), html[${PEEK}] div.G-atb div[role="menu"] { visibility: hidden !important; pointer-events: none !important; }
div[role="menu"][${SHUT}], ${TOOLS}[${SHUT}] { visibility: hidden !important; pointer-events: none !important; }
body > [${OUR_MENU}] { display: block !important; visibility: visible !important; color-scheme: light; }
html[${THEME}="dark"] > body > [${OUR_MENU}] { color-scheme: dark; }
`;

const ofMenu = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>('div.J-N[role="menuitem"]')];
const off = (item: HTMLElement): boolean => item.getAttribute('aria-disabled') === 'true' || item.classList.contains('J-N-JE');
/** Gmail's own menus, open or not. */
const itsMenus = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(`body > div.J-M[role="menu"]:not([${OUR_MENU}]), div.G-atb div.J-M[role="menu"]`)];
/** The same, of whatever make. */
const anyMenus = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(`body > div[role="menu"]:not([${OUR_MENU}]), body > ${TOOLS}:not([${OUR_MENU}]), div.G-atb div[role="menu"]`)];
/** Gmail's own menus that are up. */
export const gmailsMenus = (doc: Document): HTMLElement[] => itsMenus(doc).filter((m) => inView(m));
/** The entries of a menu that is Gmail's alone to work: one that is of several has a role of its own (menuitemradio). And those that can be chosen. */
const allEntries = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>(`[role^="menuitem"], ${TOOL}`)];
/** (Out of sight as the whole menu is while it is read, one that is not on show is known by its display.) */
const onShow = (it: HTMLElement): boolean => it.ownerDocument.defaultView?.getComputedStyle(it).display !== 'none';
const theirEntries = (menu: HTMLElement): HTMLElement[] => allEntries(menu).filter((it) => !off(it) && onShow(it));
/** A button of Gmail's gets the mouse going down and up on it. The one of the input tools, which is a link, the click too, as from a user. */
const press = (button: Element): void => (button.matches('a') ? pick(button) : down(button));
const words = (it: Element): string => (it.textContent ?? '').trim();
/** But for one with a box to type in: that is about labels. */
const choosing = (doc: Document): HTMLElement[] => itsMenus(doc).filter((m) => !m.querySelector('input') && ofMenu(m).length);

/** A copy of Gmail's menu, each entry marked with what it is for. None: it is not the one we know. */
function copyOf(kind: BarMenuOf, menu: HTMLElement): HTMLElement | null {
  const theirs = ofMenu(menu);
  const can = theirs.filter((it) => !off(it));
  const what = theirs.map((it): BarChoice | null => {
    if (off(it)) return null;
    if (kind === 'more') return 'readAll';
    const says = it.getAttribute('selector');
    return says === null ? (can.length === CHOICES.length ? CHOICES[can.indexOf(it)]! : null) : (CHOICES.find((c) => c === says) ?? null);
  });
  if (kind === 'more' ? can.length !== 1 : CHOICES.some((c) => what.filter((x) => x === c).length !== 1)) return null;
  const copy = bare(menu);
  ofMenu(copy).forEach((it, i) => {
    it.classList.remove(LIT);
    if (what[i]) it.setAttribute(CHOICE, what[i]);
    else if (off(theirs[i]!)) it.setAttribute('aria-disabled', 'true');
    else it.remove();
  });
  return copy;
}

function inEnglish(doc: Document, kind: BarMenuOf): HTMLElement {
  const div = (cls: string, ...kids: (Node | string)[]): HTMLElement => {
    const el = doc.createElement('div');
    el.className = cls;
    el.append(...kids);
    return el;
  };
  const items = ENGLISH[kind].map(([what, words]) => {
    const it = div(what ? 'J-N' : 'J-N J-N-JE', div('J-N-Jz', words));
    it.setAttribute('role', 'menuitem');
    if (what) it.setAttribute(CHOICE, what);
    else it.setAttribute('aria-disabled', 'true');
    return it;
  });
  const menu = div('J-M jQjAxd', ...items);
  menu.setAttribute('role', 'menu');
  return menu;
}

/** One of our menus while it is up. */
export interface OurMenu {
  readonly el: HTMLElement;
  /** What its entries are for, top to bottom: those that can be chosen. */
  readonly choices: readonly (BarChoice | TheirChoice)[];
}

export class BarMenus {
  /** What was copied of Gmail's. */
  private known = new Map<BarMenuOf, HTMLElement>();
  /** Gmail's menu does not come as expected: it is left alone. */
  private strange = new Set<BarMenuOf>();
  private up: OurMenu | null = null;
  /** What was asked for is not wanted any more: Gmail's menu is on its way. */
  private waits: (() => void) | null = null;
  /** Gmail's menu is on its way, or is being read: the end of that. And what was asked for meanwhile. */
  private peeking: (() => void) | null = null;
  private next: (() => void) | null = null;
  /** Ends the wait for Gmail's list. */
  private listed: (() => void) | null = null;
  /** The menu each button of Gmail's opened last. */
  private its = new WeakMap<HTMLElement, HTMLElement>();

  /** `view`: Gmail's view with the toolbar the menus belong to. */
  constructor(
    private env: Env,
    private view: () => HTMLElement | null,
  ) {
    const { doc } = env;
    for (const old of doc.querySelectorAll(`[${OUR_MENU}]`)) old.remove();
    if (doc.getElementById(STYLE_ID)) return;
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = barMenuCss();
    (doc.head ?? doc.documentElement).append(st);
  }

  stop(): void {
    this.close();
    this.peeking?.();
    this.forget();
    this.env.doc.getElementById(STYLE_ID)?.remove();
  }

  /** The menu comes up under the button `at`: at once, or as soon as Gmail's was copied. `then` runs once it is up. */
  open(kind: BarMenuOf, at: HTMLElement, then: (menu: OurMenu) => void): void {
    this.close();
    const show = (): void => then(this.show(kind, at));
    if (this.known.has(kind) || this.strange.has(kind)) return show();
    const { doc } = this.env;
    const view = this.view();
    const button = view && mainView(doc) === view ? this.gmails(kind, view) : null;
    // (Not now: there may be a better moment for it later.)
    if (!view || !button || rowEls(view).some(isTicked)) return show();
    this.copied(kind, view, button, show);
  }

  /** The menu at a button at the right, copied from the one Gmail has at its own (`button`). `then` gets none where that cannot be read. */
  openTheirs(button: HTMLElement, at: HTMLElement, then: (menu: OurMenu | null) => void): void {
    this.close();
    let copy: HTMLElement | null = null;
    let choices: TheirChoice[] = [];
    const read = (menu: HTMLElement): void => {
      const can = theirEntries(menu);
      if (!can.length) return;
      choices = can.map((it, i) => ({ button, i, words: words(it) }));
      copy = bare(menu);
      const theirs = allEntries(menu);
      allEntries(copy).forEach((it, i) => {
        lit(it, false);
        if (!onShow(theirs[i]!)) it.remove();
        else if (can.includes(theirs[i]!)) it.setAttribute(CHOICE, '');
        else it.setAttribute('aria-disabled', 'true');
      });
    };
    this.peek(button, anyMenus, read, () => then(copy && this.stand(copy, at, choices)));
  }

  /** What was chosen in such a menu is pressed in Gmail's, whatever closes or opens here meanwhile. */
  pick({ button, i, words: said }: TheirChoice): void {
    this.close();
    const read = (menu: HTMLElement): void => {
      const it = theirEntries(menu)[i];
      if (it && words(it) === said) pick(it);
    };
    this.peek(button, anyMenus, read, () => {});
    this.waits = null;
  }

  /** `then` runs once Gmail's list is on show, at once where it is. Not at all where that takes too long, or `off` says so. */
  onceListed(then: () => void, off: () => boolean): void {
    this.forget();
    const till = this.env.now() + LISTED_MS;
    // (Not at the engine's look that sees the list come: a Refresh that is due is pressed in the same moment, after that, and
    // closes a menu on its way.)
    const look = (): void => {
      this.listed = null;
      const view = this.view();
      if (view && mainView(this.env.doc) === view) return then();
      if (off() || this.env.now() >= till) return;
      this.listed = this.env.after(LIST_LOOK_MS, look);
    };
    look();
  }

  /** What waits for Gmail's list does not any more. (It is no menu yet: that one closes, as an email that goes changes the width of the list, is nothing to it.) */
  forget(): void {
    this.listed?.();
    this.listed = null;
  }

  /** Where Gmail opens it: its own arrow, or its own More. */
  private gmails(kind: BarMenuOf, view: HTMLElement): HTMLElement | null {
    const bar = listToolbar(view);
    if (kind === 'more') return bar?.querySelector<HTMLElement>('div.T-I.nf') ?? null;
    const box = bar?.querySelector('div.T-I [role="checkbox"]');
    const rest = [...(box?.closest('div.T-I')?.querySelectorAll<HTMLElement>('*') ?? [])].filter((e) => !box!.contains(e) && !e.contains(box!));
    return rest.at(-1) ?? null;
  }

  /** Gmail's menu for our choices is opened out of sight, copied, and closed again. */
  private copied(kind: BarMenuOf, view: HTMLElement, button: HTMLElement, then: () => void): void {
    const read = (menu: HTMLElement): void => {
      const copy = copyOf(kind, menu);
      if (copy) this.known.set(kind, copy);
      else this.strange.add(kind);
    };
    const wrong = (): boolean => {
      if (!rowEls(view).some(isTicked)) return false;
      const box = listToolbar(view)?.querySelector('div.T-I [role="checkbox"]');
      if (box) press(box);
      this.strange.add(kind);
      return true;
    };
    this.peek(button, choosing, read, then, wrong);
  }

  /**
   * The menu at this button of Gmail's is opened out of sight, `read`, and closed again. `then` runs after that, also
   * where none came. `wrong`: the press did something else, which is put right already. That is asked in the same step.
   * Ours closed before Gmail's came (`waits`): that is waited for all the same, for it would come up in sight otherwise.
   * What closed ours may have closed it too, as any press of the mouse does: so it is only pressed shut while it is up.
   */
  private peek(button: HTMLElement, menus: (doc: Document) => HTMLElement[], read: (menu: HTMLElement) => void, then: () => void, wrong: () => boolean = () => false): void {
    const { doc } = this.env;
    if (this.peeking) {
      this.next = () => this.peek(button, menus, read, then, wrong);
      return;
    }
    const root = doc.documentElement;
    const back = keepFocus(doc);
    // (Where Gmail has not closed it since the last time it stands there still, and is opened again with nothing new written on it. It is hidden again below, in the same step.)
    this.its.get(button)?.removeAttribute(SHUT);
    const came = new Came(() => menus(doc), true);
    const from = this.env.now();
    let menu: HTMLElement | undefined;
    let wanted = true;
    const seen = (): void => {
      root.removeAttribute(PEEK);
      back();
    };
    const end = (): void => {
      watch.stop();
      this.peeking = this.waits = null;
      // (Its button closes it as it opened it. One in which something was picked is closed already.)
      if (menu ? came.open(menu) : wanted) press(button);
      if (menu) this.shut(menu, came);
      seen();
    };
    const see = (): void => {
      const ms = this.env.now() - from;
      menu = came.menu(this.its.get(button) ?? null, ms) ?? undefined;
      if (!menu && ms < MENU_MS) return watch.soon((ms < SURE_MS ? SURE_MS : MENU_MS) - ms);
      if (menu) this.its.set(button, menu);
      if (menu && wanted) read(menu);
      end();
      const { next } = this;
      this.next = null;
      if (wanted) then();
      next?.();
    };
    // (Some of its menus stand in the toolbar itself. And one may come within the press.)
    const watch = new MenuWatch(this.env, see, () => [button.closest('div.G-atb') ?? button]);
    root.setAttribute(PEEK, '');
    watch.soon(SURE_MS);
    press(button);
    if (wrong()) {
      watch.stop();
      seen();
      return then();
    }
    this.peeking = end;
    this.waits = () => (wanted = false);
  }

  /** Gmail closed it, or does so within a moment: until then nobody sees it. (One that stands there after that is taken off as Gmail takes off its label menu.) */
  private shut(menu: HTMLElement, came: Came): void {
    if (!came.open(menu)) return;
    menu.setAttribute(SHUT, '');
    this.env.after(SHUT_MS, () => {
      if (!menu.hasAttribute(SHUT)) return;
      if (came.open(menu)) menu.style.display = 'none';
      menu.removeAttribute(SHUT);
    });
  }

  private show(kind: BarMenuOf, at: HTMLElement): OurMenu {
    const el = (this.known.get(kind)?.cloneNode(true) as HTMLElement | undefined) ?? inEnglish(this.env.doc, kind);
    return this.stand(el, at, [...el.querySelectorAll(`[${CHOICE}]`)].map((it) => it.getAttribute(CHOICE) as BarChoice));
  }

  /** It is up under the button `at`. */
  private stand(el: HTMLElement, at: HTMLElement, choices: OurMenu['choices']): OurMenu {
    const { doc } = this.env;
    el.setAttribute(OUR_MENU, '');
    const box = at.getBoundingClientRect();
    el.style.display = '';
    el.style.left = `${box.left}px`;
    el.style.top = `${box.bottom}px`;
    doc.body.append(el);
    const over = el.getBoundingClientRect().right - (doc.defaultView?.innerWidth ?? Infinity);
    if (over > 0) el.style.left = `${box.left - over}px`;
    // (The mouse takes no focus here either.)
    el.addEventListener('mousedown', (e) => e.preventDefault());
    this.up = { el, choices };
    return this.up;
  }

  /** The entry at this element that can be chosen, by its number from the top. None: -1. */
  at(target: EventTarget | null): number {
    const it = (target as Element | null)?.closest?.(`[${CHOICE}]`);
    return it && this.up?.el.contains(it) ? [...this.up.el.querySelectorAll(`[${CHOICE}]`)].indexOf(it) : -1;
  }

  /** This entry is lit, and no other. */
  light(i: number): void {
    this.up?.el.querySelectorAll(`[${CHOICE}]`).forEach((it, n) => lit(it, n === i));
  }

  close(): void {
    this.waits?.();
    this.waits = this.next = null;
    this.up?.el.remove();
    this.up = null;
  }
}
