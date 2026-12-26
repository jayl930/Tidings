/**
 * The two menus of the toolbar over our list (bar.ts): the one at the arrow
 * beside the box, which says which rows to tick, and More with nothing
 * ticked. Both are copies of Gmail's own, so that they look like Gmail's and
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
 * Ours carries a mark of its own (OUR_MENU), so that nobody takes it for
 * one of Gmail's.
 */
import { bare } from './bare';
import { THEME } from './column';
import { isTicked, mainView, rowEls } from './dom';
import type { Env } from './env';
import { keepFocus, press } from './press';

export type BarMenuOf = 'select' | 'more';
export const CHOICES = ['all', 'none', 'read', 'unread', 'starred', 'unstarred'] as const;
/** What an entry is for: which rows are ticked, or (in More) all of the list is marked as read. */
export type BarChoice = (typeof CHOICES)[number] | 'readAll';

/** The mark on a menu of ours. */
export const OUR_MENU = 'data-tidings-menu-own';
/** The attribute on the page's root element while Gmail's own menu is open for us to copy. */
const PEEK = 'data-tidings-peek';
/** The mark on an entry of ours: what it is for. */
const CHOICE = 'data-tidings-choice';
const STYLE_ID = 'tidings-bar-menu';
/** The class Gmail has for the entry under the mouse or the keys. */
const LIT = 'J-N-JT';

/** So long Gmail gets to bring its menu, ms, and so often it is looked for. */
export const MENU_MS = 400;
const LOOK_MS = 10;

const ENGLISH: Record<BarMenuOf, readonly (readonly [BarChoice | null, string])[]> = {
  select: [['all', 'All'], ['none', 'None'], ['read', 'Read'], ['unread', 'Unread'], ['starred', 'Starred'], ['unstarred', 'Unstarred']],
  more: [['readAll', 'Mark all as read'], [null, 'Select messages to see more actions']],
};

/** (The colours of the card are for a menu that Gmail's style sheet does not reach: it has them itself.) */
export const barMenuCss = (): string => `
html[${PEEK}] > body > div.J-M[role="menu"]:not([${OUR_MENU}]), html[${PEEK}] div.G-atb div.J-M[role="menu"] { visibility: hidden !important; pointer-events: none !important; }
body > div.J-M[${OUR_MENU}] { display: block !important; visibility: visible !important; color-scheme: light; }
html[${THEME}="dark"] > body > div.J-M[${OUR_MENU}] { color-scheme: dark; }
`;

const ofMenu = (menu: HTMLElement): HTMLElement[] => [...menu.querySelectorAll<HTMLElement>('div.J-N[role="menuitem"]')];
const off = (item: HTMLElement): boolean => item.getAttribute('aria-disabled') === 'true' || item.classList.contains('J-N-JE');
/** Gmail's own menus that are up. */
export const gmailsMenus = (doc: Document): HTMLElement[] => [...doc.querySelectorAll<HTMLElement>(`body > div.J-M[role="menu"]:not([${OUR_MENU}]), div.G-atb div.J-M[role="menu"]`)].filter((m) => m.style.display !== 'none');
/** But for one with a box to type in: that is about labels. */
const menusUp = (doc: Document): HTMLElement[] => gmailsMenus(doc).filter((m) => !m.querySelector('input'));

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
  readonly choices: readonly BarChoice[];
}

export class BarMenus {
  /** What was copied of Gmail's. */
  private known = new Map<BarMenuOf, HTMLElement>();
  /** Gmail's menu does not come as expected: it is left alone. */
  private strange = new Set<BarMenuOf>();
  private up: OurMenu | null = null;
  /** Ends the wait for Gmail's. */
  private waits: (() => void) | null = null;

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
    this.peek(kind, view, button, show);
  }

  /** Where Gmail opens it: its own arrow, or its own More. */
  private gmails(kind: BarMenuOf, view: HTMLElement): HTMLElement | null {
    const bar = view.querySelector('div.G-atb');
    if (kind === 'more') return bar?.querySelector<HTMLElement>('div.T-I.nf') ?? null;
    const box = bar?.querySelector('div.T-I [role="checkbox"]');
    const rest = [...(box?.closest('div.T-I')?.querySelectorAll<HTMLElement>('*') ?? [])].filter((e) => !box!.contains(e) && !e.contains(box!));
    return rest.at(-1) ?? null;
  }

  /** Gmail's menu is opened out of sight, copied, and closed again. */
  private peek(kind: BarMenuOf, view: HTMLElement, button: HTMLElement, then: () => void): void {
    const { doc } = this.env;
    const root = doc.documentElement;
    const back = keepFocus(doc);
    const were = new Set(menusUp(doc));
    const from = this.env.now();
    let next: (() => void) | null = null;
    let menu: HTMLElement | undefined;
    const end = (): void => {
      next?.();
      this.waits = null;
      // (Its button closes it as it opened it.)
      press(button);
      if (menu) menu.style.display = 'none';
      root.removeAttribute(PEEK);
      back();
    };
    root.setAttribute(PEEK, '');
    press(button);
    if (rowEls(view).some(isTicked)) {
      const box = view.querySelector('div.G-atb div.T-I [role="checkbox"]');
      if (box) press(box);
      root.removeAttribute(PEEK);
      back();
      this.strange.add(kind);
      return then();
    }
    this.waits = end;
    const look = (): void => {
      menu = menusUp(doc).find((m) => !were.has(m) && ofMenu(m).length);
      if (!menu && this.env.now() - from < MENU_MS) {
        next = this.env.after(LOOK_MS, look);
        return;
      }
      const copy = menu && copyOf(kind, menu);
      if (copy) this.known.set(kind, copy);
      else if (menu) this.strange.add(kind);
      end();
      then();
    };
    next = this.env.after(LOOK_MS, look);
  }

  private show(kind: BarMenuOf, at: HTMLElement): OurMenu {
    const { doc } = this.env;
    const el = (this.known.get(kind)?.cloneNode(true) as HTMLElement | undefined) ?? inEnglish(doc, kind);
    el.setAttribute(OUR_MENU, '');
    const box = at.getBoundingClientRect();
    el.style.display = '';
    el.style.left = `${box.left}px`;
    el.style.top = `${box.bottom}px`;
    doc.body.append(el);
    // (The mouse takes no focus here either.)
    el.addEventListener('mousedown', (e) => e.preventDefault());
    this.up = { el, choices: [...el.querySelectorAll(`[${CHOICE}]`)].map((it) => it.getAttribute(CHOICE) as BarChoice) };
    return this.up;
  }

  /** The entry at this element that can be chosen, by its number from the top. None: -1. */
  at(target: EventTarget | null): number {
    const it = (target as Element | null)?.closest?.(`[${CHOICE}]`);
    return it && this.up?.el.contains(it) ? [...this.up.el.querySelectorAll(`[${CHOICE}]`)].indexOf(it) : -1;
  }

  /** This entry is lit, and no other. */
  light(i: number): void {
    this.up?.el.querySelectorAll(`[${CHOICE}]`).forEach((it, n) => it.classList.toggle(LIT, n === i));
  }

  close(): void {
    this.waits?.();
    this.up?.el.remove();
    this.up = null;
  }
}
