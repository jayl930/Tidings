/**
 * The toolbar over Gmail's lists, on the page made for tests (page.ts has
 * the rest of that page): what stands in it, the box at its left that ticks
 * the rows, its two menus, and the button at its right that turns the split
 * layout on and off. What its buttons do to the ticked rows is page.ts's.
 *
 * What was seen on real Gmail: the groups the buttons stand in, their
 * numbers, and which of them are on show when (lib/engine/dom.ts); where
 * each stands (2026-12-16); the classes for the mouse (T-I-JW), a button
 * held down (T-I-Zf-aw2) and the focus of the keyboard (T-I-JO); that a menu
 * of Gmail's is made when it is first opened, and stays in the page out of
 * sight from then on: that of More right under body, that of the arrow beside
 * the box in the toolbar, behind its groups (2026-12-25).
 *
 * Not looked up yet, and made here as Gmail's other buttons and menus are:
 * the box with its arrow, what the box is called with only some rows ticked,
 * the two menus of the bar with nothing ticked (the one at the arrow, and
 * More), and the button for the split layout.
 *
 * Seen since (2026-12-25): with only some rows ticked the box has the class
 * T-Jo-ayH; the icon of Mark as unread is a drawing in the page (svg.aoH) and
 * no picture of the style sheet; Automate stands in the toolbar of the
 * account that was looked at. What Automate opens nobody has looked up: here
 * it is nothing, or what a scene says (page.ts, `onAutomate`), and it is
 * written down for which mail it was pressed.
 *
 * At the right stand, after the count (live 2026-12-25): the button for the
 * split layout, one without a name (its arrow), Input tools, Select input
 * tool (an arrow too), each 20 x 20. Their two menus were looked at in round 19,
 * and are in the page before they are first opened. That of the kinds of split
 * is one of Gmail's, inside the toolbar, and nothing in it says which kind is in
 * use. That of the input tools is of another make: ul.d-Na-JG-M right under body
 * with an entry in each li.d-Na-N, all without a role, some of them hidden, the
 * first with the focus. So are its button and the one beside it (a.d-Na-JX-I). How a horizontal split looks is not on this page:
 * what was picked is written down (page.ts), and the list stands as in none.
 */
import type { ThreadId } from '../core/types';
import { open, shut } from './shut';

/** What the toolbar needs of the page it is on. */
export interface BarPage {
  readonly doc: Document;
  after(ms: number, fn: () => void): void;
  between(lo: number, hi: number): number;
  /** The rows of the list under the toolbar, top to bottom. */
  rows(): { id: ThreadId; unread: boolean; starred: boolean; ticked: boolean }[];
  /** These rows are ticked from now on, and no others. */
  tick(ids: readonly ThreadId[]): void;
  /** The list is on show. */
  there(): boolean;
  /** Every conversation of the list is marked as read. */
  readAll(): void;
  /** The split layout goes on or off, or to the kind that was picked. */
  turn(kind?: SplitKind): void;
  /** Which of them is in use. */
  split(): SplitKind;
  /** The input tool that was picked. */
  tool(name: string): void;
  /** Automate was pressed for the ticked rows. */
  automate(): void;
  /** Something that is not there was pressed. */
  wrong(what: string): void;
}

/** The kinds of split, as Gmail's menu has them. */
export const SPLITS = ['No split', 'Vertical split', 'Horizontal split'] as const;
export type SplitKind = (typeof SPLITS)[number];
export const TOOLS = ['English', 'Korean'] as const;
/** One that is in the menu, and not on show. */
const HIDDEN_TOOL = 'Show Input Tools';

type Button = [act: string, cls: string, name: string, icon: string];
const one = ([act, cls, name, icon]: Button, more = ''): string =>
  `<div class="T-I J-J5-Ji ${cls} T-I-ax7" role="button" tabindex="0"${act ? ` act="${act}"` : ''}${more} aria-label="${name}" data-tooltip="${name}" title="${name}"><div class="asa"><div class="${icon}T-I-J3 J-J5-Ji"></div></div></div>`;
const MENU = ' aria-haspopup="true"';
const tool = (cls: string, name: string, icon: string, more = ''): string =>
  `<a class="d-Na-JX-I d-Na-JG ${cls}" role="button" tabindex="0"${more} aria-label="${name}" data-tooltip="${name}" title="${name}"><div class="asa"><div class="${icon} T-I-J3 J-J5-Ji"></div></div></a>`;
const group = (inside: string, wide = '', hidden = true): string => `<div class="G-Ni J-J5-Ji${wide}"${hidden ? ' style="display: none;"' : ''}>${inside}</div>`;

const SELECT = `<div class="T-I J-J5-Ji T-Pm T-I-ax7 L3" role="button" tabindex="0" aria-haspopup="true" aria-expanded="false" aria-label="Select" data-tooltip="Select" title="Select" style="user-select: none;"><div class="J-J5-Ji"><span class="T-Jo J-J5-Ji" role="checkbox" aria-checked="false" dir="ltr" tabindex="-1"><div class="T-Jo-auh" role="presentation"></div></span></div><div class="G-asx T-I-J3 J-J5-Ji"></div></div>`;

/** The toolbar over a list, with nothing ticked. */
export const listBar = (): string => `<div class="D E G-atb" gh="tm"><div class="nH aqK">
  <div class="Cq aqL" gh="mtb"><div class="bzn"><div class="G-tF">${[
    group(SELECT, '', false),
    group(one(['7', 'lR mA', 'Archive', 'ar8 ']) + one(['9', 'nN mA', 'Report spam', 'asl ']) + one(['10', 'nX mA', 'Delete', 'ar9 ']), ' G-aE'),
    group(one(['1', 'mA', 'Mark as read', 'fake-read ']) + one(['2', 'bvt mA', 'Mark as unread', '']).replace(/<div class="T-I-J3 J-J5-Ji"><\/div>/, '<svg class="aoH" viewBox="0 0 24 24" width="20" height="20" jsname="icon"><path d="M3 6h12v12H3zM17 3h5v5h-5z"></path></svg>') + one(['290', 'mA', 'Snooze', 'fake-snooze ']) + one(['95', 'mA', 'Add to Tasks', 'fake-tasks ']), ' G-aE'),
    group(one(['', 'T-I-Js-IF ns L3', 'Move to', 'ase '], MENU) + one(['', 'T-I-Js-Gs mw L3', 'Labels', 'asb '], MENU) + one(['358', 'mA', 'Automate', 'fake-automate '])),
    group(one(['20', 'nu L3', 'Refresh', 'asf ']), '', false),
    group(one(['', 'nf L3', 'More', 'fake-more '], MENU), '', false),
  ].join('')}</div></div></div>
  <div class="Cr aqJ"><div class="ar5 J-J5-Ji"><span class="Di"><div class="amH J-J5-Ji"><span class="Dj"></span></div><div class="T-I J-J5-Ji amD T-I-awG T-I-ax7 T-I-Js-IF L3 T-I-JE" role="button" aria-disabled="true" aria-label="Newer" data-tooltip="Newer"><div class="fake-newer T-I-J3 J-J5-Ji"></div></div><div class="T-I J-J5-Ji amD T-I-awG T-I-ax7 T-I-Js-Gs L3" role="button" tabindex="0" aria-label="Older" data-tooltip="Older"><div class="fake-older T-I-J3 J-J5-Ji"></div></div></span></div>${one(['', 'fake-split L3', 'Toggle split pane mode', 'fake-panes '])}${one(['', 'fake-splits L3', '', 'fake-arrow '], MENU)}${tool('fake-tool', 'Input tools', 'fake-input')}${tool('fake-tools', 'Select input tool', 'fake-arrow', MENU)}</div>
</div></div>`;

/** Where the list ends on this page, the arrow to older mail leads nowhere. */
export function olderIs(el: HTMLElement, on: boolean): void {
  const b = el.querySelector<HTMLElement>('.ar5 .T-I[aria-label="Older"]');
  b?.classList.toggle('T-I-JE', !on);
  if (on) b?.removeAttribute('aria-disabled');
  else b?.setAttribute('aria-disabled', 'true');
}

/** The words of the menu at the arrow, each with the mark Gmail has on it. */
const CHOICES: [what: string, name: string][] = [
  ['all', 'All'],
  ['none', 'None'],
  ['read', 'Read'],
  ['unread', 'Unread'],
  ['starred', 'Starred'],
  ['unstarred', 'Unstarred'],
];

const entry = (name: string): string => `<div class="J-N KNheLb" role="menuitem" style="user-select: none;"><div class="J-N-Jz">${name}</div></div>`;

/** One menu of the toolbar: made when it is first opened, closed by its button and by a press anywhere else. */
class Menu {
  private el: HTMLElement | null = null;
  private open = false;
  private turn = 0;
  /** Where the mouse was as its button was pressed: going up again there it picks nothing. */
  private spot = '';

  constructor(
    private page: BarPage,
    readonly button: HTMLElement,
    private inside: string,
    private picked: (item: HTMLElement) => void,
    /** What it says is seen to as it comes up. */
    private comes: (menu: HTMLElement) => void = () => {},
    /** What it stands in. */
    private home: HTMLElement = page.doc.body,
    /** It is the one of the input tools, which is of another make. */
    private tools = false,
  ) {
    page.doc.addEventListener('mousedown', (e) => {
      const at = e.target as Element | null;
      if (this.open && !this.el?.contains(at) && !button.contains(at)) this.shut();
    });
  }

  press(e: MouseEvent): void {
    if (this.open) return this.shut();
    this.spot = `${e.clientX},${e.clientY}`;
    this.says(true);
    const me = ++this.turn;
    this.page.after(this.page.between(8, 30), () => me === this.turn && this.up());
  }

  private says(open: boolean): void {
    this.open = open;
    this.button.setAttribute('aria-expanded', String(open));
    this.button.classList.toggle('T-I-Zf-aw2', open);
  }

  private up(): void {
    const { doc } = this.page;
    const el = (this.el ??= this.make());
    const at = this.button.getBoundingClientRect();
    open(el, this.home);
    // (It is placed from what holds it. Where nothing about it does, that is the page, whatever room the page's body keeps free at its top.)
    const holds = el.offsetParent;
    const from = holds && holds !== doc.body ? holds.getBoundingClientRect() : { left: 0, top: 0 };
    // (It stays inside the window, as Gmail's do: those at the right end of the toolbar would run out of it.)
    const over = at.left + el.getBoundingClientRect().width - (doc.defaultView?.innerWidth ?? Infinity);
    el.style.left = `${at.left - Math.max(0, over) - from.left}px`;
    el.style.top = `${at.bottom - from.top}px`;
    el.style.visibility = 'visible';
    this.comes(el);
  }

  shut(): void {
    this.says(false);
    this.turn++;
    if (this.el) shut(this.el);
  }

  /** It is in the page from now on, closed. */
  there(): this {
    this.el = this.make();
    this.home.append(this.el);
    this.el.style.display = 'none';
    return this;
  }

  private make(): HTMLElement {
    const el: HTMLElement = this.page.doc.createElement(this.tools ? 'ul' : 'div');
    el.className = this.tools ? 'd-Na-JG-M' : 'J-M jQjAxd';
    if (!this.tools) el.setAttribute('role', 'menu');
    el.style.cssText = 'user-select: none;';
    el.innerHTML = this.inside;
    const item = (e: Event): HTMLElement | null => (e.target as Element | null)?.closest?.<HTMLElement>('.J-N[role="menuitem"], .d-Na-N') ?? null;
    let down: HTMLElement | null = null;
    el.addEventListener('mousedown', (e) => (down = item(e)));
    el.addEventListener('mouseup', (e) => {
      const it = item(e);
      const pressed = it && it === down;
      down = null;
      if (!pressed || !this.open || it.getAttribute('aria-disabled') === 'true' || this.spot === `${e.clientX},${e.clientY}`) return;
      this.shut();
      this.picked(it);
    });
    return el;
  }
}

/** The toolbar in the list view `el` does what Gmail's does. */
export class ListBar {
  private box: HTMLElement;
  private menus: Menu[];

  constructor(
    private page: BarPage,
    private el: HTMLElement,
  ) {
    const select = el.querySelector<HTMLElement>('.T-Pm')!;
    this.box = select.querySelector<HTMLElement>('.T-Jo')!;
    const more = el.querySelector<HTMLElement>('.nf')!;
    const items = CHOICES.map(([what, name]) => `<div class="J-N" selector="${what}" role="menuitem" style="user-select: none;"><div class="J-N-Jz">${name}</div></div>`).join('');
    const pick = new Menu(page, select, `<div class="SK AX">${items}</div>`, (it) => this.choose(it.getAttribute('selector')!), undefined, el.querySelector<HTMLElement>('.G-tF')!);
    const rest = new Menu(page, more, '<div class="SK AX"><div class="J-N" role="menuitem"><div class="J-N-Jz">Mark all as read</div></div><div class="J-Kh"></div><div class="J-N J-N-JE" role="menuitem" aria-disabled="true"><div class="J-N-Jz">Select messages to see more actions</div></div></div>', () => page.readAll());
    const kinds = new Menu(page, el.querySelector<HTMLElement>('.fake-splits')!, SPLITS.map((name) => entry(name)).join(''), (it) => page.turn(it.textContent as SplitKind), undefined, el.querySelector<HTMLElement>('.aqJ')!).there();
    const tool = (name: string): string => `<li class="d-Na-N"${name === HIDDEN_TOOL ? ' style="display: none;"' : ''}><span>${name}</span></li>`;
    const tools = new Menu(page, el.querySelector<HTMLElement>('.fake-tools')!, [HIDDEN_TOOL, ...TOOLS].map(tool).join(''), (it) => page.tool(it.textContent!), undefined, undefined, true).there();
    this.menus = [pick, rest, kinds, tools];
    for (const m of [kinds, tools]) this.pressed(m.button, (e) => m.press(e));
    this.pressed(el.querySelector<HTMLElement>('.fake-tool')!, () => page.tool(TOOLS[0]));
    // The box ticks and unticks, the rest of its button opens the menu.
    this.pressed(select, (e, at) => (this.box.contains(at) ? this.flip() : pick.press(e)));
    // (With rows ticked it is another menu: hands.ts.)
    this.pressed(more, (e) => void (page.rows().some((r) => r.ticked) || rest.press(e)));
    this.pressed(el.querySelector<HTMLElement>('.fake-split')!, () => page.turn());
    this.pressed(el.querySelector<HTMLElement>('[act="358"]')!, () => page.automate());
    this.lit();
  }

  /** The classes Gmail's script puts on a button: under the mouse, held down, with the focus. */
  private lit(): void {
    const bar = this.el.querySelector<HTMLElement>('.G-atb')!;
    let held: Element | null = null;
    for (const b of bar.querySelectorAll<HTMLElement>('.T-I')) {
      const says = (type: string, cls: string, on: boolean): void => b.addEventListener(type, () => void b.classList.toggle(cls, on && !b.classList.contains('T-I-JE')));
      says('mouseenter', 'T-I-JW', true);
      says('mouseleave', 'T-I-JW', false);
      says('focusin', 'T-I-JO', true);
      says('focusout', 'T-I-JO', false);
      b.addEventListener('mousedown', () => {
        if (b.classList.contains('T-I-JE')) return;
        held = b;
        b.classList.add('T-I-Zf-aw2');
      });
    }
    const select = this.box.closest('.T-I')!;
    select.addEventListener('mouseenter', () => this.box.classList.add('T-Jo-JW'));
    select.addEventListener('mouseleave', () => this.box.classList.remove('T-Jo-JW'));
    this.page.doc.addEventListener('mouseup', () => {
      if (held?.getAttribute('aria-expanded') !== 'true') held?.classList.remove('T-I-Zf-aw2');
      held = null;
    });
  }

  /** A button takes the mouse going down and up on it. */
  private pressed(button: HTMLElement, fn: (e: MouseEvent, at: Element | null) => void): void {
    let down: Element | null = null;
    button.addEventListener('mousedown', (e) => (down = e.target as Element | null));
    button.addEventListener('mouseup', (e) => {
      const at = down;
      down = null;
      if (!at) return;
      if (!this.page.there()) return this.page.wrong(`the toolbar's button ${button.getAttribute('title')}`);
      fn(e as MouseEvent, at);
    });
  }

  private flip(): void {
    const rows = this.page.rows();
    this.page.tick(rows.some((r) => r.ticked) ? [] : rows.map((r) => r.id));
  }

  private choose(what: string): void {
    const is: Record<string, (r: ReturnType<BarPage['rows']>[number]) => boolean> = { all: () => true, none: () => false, read: (r) => !r.unread, unread: (r) => r.unread, starred: (r) => r.starred, unstarred: (r) => !r.starred };
    this.page.tick(this.page.rows().filter(is[what]!).map((r) => r.id));
  }

  /** The box says how many of the rows are ticked. */
  says(ticked: number, of: number): void {
    const all = ticked > 0 && ticked === of;
    const some = ticked > 0 && !all;
    this.box.classList.toggle('T-Jo-Jp', all);
    this.box.classList.toggle('T-Jo-ayH', some);
    this.box.setAttribute('aria-checked', some ? 'mixed' : String(all));
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    for (const m of this.menus) m.shut();
  }
}
