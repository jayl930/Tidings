/**
 * What Gmail's own buttons, menus and keys do that no command of ours stands
 * for, on the page made for tests (page.ts has the rest of that page):
 * Report spam, Snooze, Mute under "More", and Move to. Each takes the mail
 * out of the inbox, with Gmail's notice and its Undo, and Gmail leaves the
 * email it was done to by itself.
 *
 * Seen on real Gmail: Snooze's menu is div.brx, and its "Pick date & time"
 * (icon .bsJ) opens a dialog; Mute has the icon .vObQUe under More. An item is
 * taken as the mouse goes up on it, and a click seldom follows; Enter takes the
 * one that is lit up (.J-N-JT). The button of Snooze has the number 290, that
 * of Report spam 9, over the reader and over a split list with an email beside
 * it (2026-12-16). Taken to be the same, and not looked up yet: that a list's
 * toolbar has them with the same marks while rows are ticked, and that these
 * menus are right under body like the others. Nor was it looked up what marking
 * as important by + and - looks like: here Gmail says so with an Undo, as it
 * does for the rest. What _ does to ticked rows is not known: nothing here.
 * How Snooze's comes and goes was seen since (round 19). How that of More is
 * hidden while it is closed was not: a scene says it (shut.ts).
 *
 * The entries of More are the same for ticked rows and over an open email, each
 * with its icon. The number Gmail logs one under is another in each of the two
 * places, and over an email Add star and Remove star share theirs (live in
 * 1.0.512). What applies to none of the mail is there, and not shown. What those
 * for a star do is in page.ts. Taken to be the same, and not looked up: that
 * Gmail leaves the email for Mark as unread there as for its button. The order
 * of the entries, and Print, are made up.
 *
 * The menu of More takes no focus: its button has that from the press on, and
 * hears the keys for it. Escape closes it only with the focus there (live in
 * 1.0.511). Taken to be the same: the arrows and Enter. With the menu closed
 * Enter and the space bar on that button open it, as on any.
 */
import type { Facts, ThreadId } from '../core/types';
import { asSeen, isShut, madeWithTheFirst, menuLeft, open, shut } from './shut';

/** What this needs of the page. */
export interface HandsPage {
  readonly doc: Document;
  after(ms: number, fn: () => void): void;
  between(lo: number, hi: number): number;
  /** The mail a button or a key is about at this moment: the ticked rows, else the email that is up. */
  mail(): ThreadId[];
  /** Gmail takes these out of the inbox, and says so. */
  leaves(words: string, ids: readonly ThreadId[]): void;
  /** Gmail says that it did something that leaves the mail where it is. */
  says(words: string): void;
  /** Gmail marks these as important, or as not important, and says so. */
  marks(important: boolean, ids: readonly ThreadId[]): void;
  /** How this conversation is. */
  facts(id: ThreadId): Facts;
  /** These get a star, or lose it, by the menu. */
  stars(on: boolean, ids: readonly ThreadId[]): void;
  /** Or are marked as read, or as unread. */
  reads(on: boolean, ids: readonly ThreadId[]): void;
  /** Move to opens, or closes. */
  moveTo(): void;
  /** The menu's style is another one: whoever follows it is told. */
  restyled(el: Element, was: string | null): void;
}

const ITEM = 'user-select: none;';
/** The items of the two menus: their marks, their words, and what Gmail says once it is done. Null: nothing is done to mail. */
const SNOOZE: [html: string, says: string | null][] = [
  ['Later today', 'Conversation snoozed.'],
  ['Tomorrow', 'Conversation snoozed.'],
  ['<div class="bsJ"></div>Pick date &amp; time', null],
];
const MORE: [html: string, says: string | null][] = [
  ['<div class="Kk8Fcb"></div>Mark as important', null],
  ['<div class="dfPhoc"></div>Mark as not important', null],
  ['<div class="vObQUe"></div>Mute', 'Conversation muted.'],
  ['Print', null],
  ['<div class="PsK1ye"></div>Add star', null],
  ['<div class="H9wCl"></div>Remove star', null],
  ['<div class="tQ7uhd"></div>Mark as read', null],
  ['<div class="xdwIuc"></div>Mark as unread', null],
  ['<div class="tQ7uhd"></div>Mark all as read', null],
];
type Marked = 'important' | 'starred' | 'unread';
/** The numbers Gmail logs an entry under, over an open email and for ticked rows, and what it makes of the mail. (None has an `act`.) */
const ENTRIES: Record<string, { log: [open: number, ticked: number]; makes?: [what: Marked, is: boolean] }> = {
  'Mark as important': { log: [121766, 172448], makes: ['important', true] },
  'Mark as not important': { log: [121766, 172448], makes: ['important', false] },
  Mute: { log: [188046, 56753] },
  'Add star': { log: [20511, 56746], makes: ['starred', true] },
  'Remove star': { log: [20511, 56754], makes: ['starred', false] },
  'Mark as read': { log: [25471, 56750], makes: ['unread', false] },
  'Mark as unread': { log: [20284, 56751], makes: ['unread', true] },
};
/** It is there for no row at all being ticked. */
const NEVER = 'Mark all as read';
const isOff = (item: Element): boolean => item.classList.contains('J-N-JE');

/** One of Gmail's menus without a box to type in. */
class Popup {
  private el: HTMLElement | null = null;
  private turn = 0;
  private for: ThreadId[] = [];
  /** The button that opened it. Null: a key did. */
  private button: Element | null = null;

  /** `onButton`: the menu takes no focus, and its button hears the keys for it. */
  constructor(
    private page: HandsPage,
    private cls: string,
    private items: [html: string, says: string | null][],
    private onButton = false,
  ) {
    page.doc.addEventListener('mousedown', (e) => {
      // (Not at its own button: that closes it as it opened it, with the mouse going up.)
      const at = e.target as Element | null;
      if (this.up && !this.el!.contains(at) && !this.button?.contains(at)) this.shut();
    });
    madeWithTheFirst(page.doc, () => {
      if (this.el || this.anew) return;
      this.el = this.make();
      page.doc.body.append(this.el);
      shut(this.el);
    });
  }

  get up(): boolean {
    return !!this.el && !isShut(this.el);
  }

  /** It is another element each time it opens. */
  private get anew(): boolean {
    return this.cls === 'brx' && asSeen(this.page.doc);
  }

  /** `ids`: the mail it is for, where that is not what is ticked or up: a row's own button. */
  press(button: Element | null = null, ids = this.page.mail()): void {
    if (this.up) return this.shut();
    this.button = button;
    this.for = ids;
    if (!this.for.length) return;
    const me = ++this.turn;
    this.page.after(this.page.between(15, 40), () => {
      if (me !== this.turn) return;
      const { doc } = this.page;
      const el = (this.el ??= this.make());
      this.fit(el);
      open(el, doc.body);
      this.stand();
      this.light([...el.children].findIndex((item) => !isOff(item)));
      // (Gmail writes its place on it again as it gets the focus, and once more a moment later. When it does so is a guess: such a menu was seen at a place of its own for one frame, live round 18.)
      el.addEventListener('focus', () => this.stand(), { once: true });
      el.focus();
      if (!this.anew) this.page.after(this.page.between(5, 60), () => me === this.turn && this.up && this.stand(true));
    });
  }

  /** The entries as they are for this mail: what it is already is not shown, and each has the number of the place it is in. */
  private fit(el: HTMLElement): void {
    for (const item of el.children as Iterable<HTMLElement> & HTMLCollection) {
      const words = item.textContent!;
      const it = ENTRIES[words];
      if (it) item.setAttribute('jslog', `${it.log[this.button?.closest('.aeH') ? 0 : 1]}; u014N:cOuCgd,xr6bB`);
      const makes = it?.makes;
      const off = words === NEVER || (!!makes && this.for.every((id) => !!this.page.facts(id)[makes[0]] === makes[1]));
      item.classList.toggle('J-N-JE', off);
      for (const name of ['aria-hidden', 'aria-disabled']) off ? item.setAttribute(name, 'true') : item.removeAttribute(name);
      item.style.display = off ? 'none' : '';
    }
  }

  /** Where Gmail has it: at its own button. (The first time it comes it is much too wide for a moment. That is what a place far to the left of the button told, live round 18: nobody saw it.) */
  private stand(again = false): void {
    const el = this.el!;
    if (again) el.classList.remove('fake-wide');
    const was = el.getAttribute('style');
    el.style.left = menuLeft(this.page.doc);
    el.style.top = '90px';
    this.page.restyled(el, was);
  }

  shut(): void {
    this.turn++;
    if (!this.el) return;
    if (this.el.contains(this.page.doc.activeElement)) (this.page.doc.activeElement as HTMLElement).blur();
    if (!this.anew) {
      const was = this.el.getAttribute('style');
      shut(this.el);
      return was === this.el.getAttribute('style') ? undefined : this.page.restyled(this.el, was);
    }
    const { el } = this;
    this.el = null;
    this.page.after(this.page.between(3, 17), () => el.remove());
  }

  private light(at: number): void {
    [...this.el!.children].forEach((item, i) => item.classList.toggle('J-N-JT', i === at));
  }

  private pick(at: number): void {
    const says = this.items[at]?.[1];
    const item = this.el!.children[at];
    if (!item || isOff(item)) return;
    const [what, is] = ENTRIES[item.textContent!]?.makes ?? [];
    this.shut();
    if (what === 'starred') this.page.stars(is!, this.for);
    if (what === 'important') this.page.marks(is!, this.for);
    if (what === 'unread') this.page.reads(!is, this.for);
    if (says) this.page.leaves(says, this.for);
  }

  private make(): HTMLElement {
    const el = this.page.doc.createElement('div');
    el.className = this.anew ? 'J-M brx J-M brx-ayU' : `J-M ${this.cls} fake-wide`;
    el.setAttribute('role', 'menu');
    if (!this.onButton) el.tabIndex = 0;
    // (A browser gives the focus to nothing that has no tabindex. A document without one would.)
    else el.focus = () => {};
    el.style.cssText = ITEM;
    el.innerHTML = this.items.map(([html]) => `<div class="J-N" role="menuitem"><div class="J-N-Jz">${html}</div></div>`).join('');
    const at = (e: Event): number => [...el.children].indexOf((e.target as Element).closest('.J-N')!);
    let down = -1;
    el.addEventListener('mousedown', (e) => (down = at(e)));
    el.addEventListener('mouseup', (e) => down >= 0 && down === at(e) && this.pick(down));
    el.addEventListener('keydown', (e) => this.key(e));
    return el;
  }

  /** A key in the menu, or on the button that has its keys. */
  key(e: KeyboardEvent): void {
    if (!this.up) return void ((e.key === 'Enter' || e.key === ' ') && this.press(e.currentTarget as Element));
    const all = [...this.el!.children];
    const lit = all.findIndex((item) => item.classList.contains('J-N-JT'));
    const next = (way: 1 | -1): void => {
      let at = lit + way;
      while (all[at] && isOff(all[at]!)) at += way;
      if (all[at]) this.light(at);
    };
    if (e.key === 'ArrowDown') next(1);
    else if (e.key === 'ArrowUp') next(-1);
    else if (e.key === 'Enter') this.pick(lit);
    else if (e.key === 'Escape') this.shut();
  }
}

export class GmailsOwn {
  readonly snooze: Popup;
  readonly more: Popup;

  constructor(private page: HandsPage) {
    this.snooze = new Popup(page, 'brx', SNOOZE);
    this.more = new Popup(page, 'fake-more', MORE, true);
  }

  /** The buttons of a toolbar do what they say. They take the mouse going down and up on them. `there`: the toolbar is on show, for some mail. `settled`: a press on it opens a menu by now. */
  attach(bar: Element, there: () => boolean, settled: () => boolean = () => true): void {
    for (const b of bar.querySelectorAll<HTMLElement>('[act="9"], [act="290"], [act="95"], .nf')) {
      let down = false;
      b.addEventListener('mousedown', () => (down = true));
      if (b.matches('.nf')) b.addEventListener('keydown', (e) => there() && this.more.key(e));
      b.addEventListener('mouseup', () => {
        const pressed = down && there();
        down = false;
        if (!pressed) return;
        const act = b.getAttribute('act');
        // (It says that it cannot be pressed.)
        if (b.getAttribute('aria-disabled') === 'true') return;
        if (act === '9') this.page.leaves('Conversation reported as spam.', this.page.mail());
        else if (act === '95') this.page.says('Added to Tasks.');
        else if (settled()) (act === '290' ? this.snooze : this.more).press(b);
      });
    }
  }

  /** Gmail's own keys, by the numbers of their three events. False: none of these. */
  typed(strokes: string): boolean {
    const ids = this.page.mail();
    if (!ids.length) return false;
    if (strokes === '49 33 49') this.page.leaves('Conversation reported as spam.', ids);
    else if (strokes === '77 109 77') this.page.leaves('Conversation muted.', ids);
    else if (strokes === '66 98 66') this.snooze.press();
    else if (strokes === '187 61 187' || strokes === '187 43 187') this.page.marks(true, ids);
    else if (strokes === '189 45 189') this.page.marks(false, ids);
    else return false;
    return true;
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.snooze.up) this.snooze.shut();
    if (this.more.up) this.more.shut();
  }
}

// ---- where a scene finds them ----

/** A button of the reader's toolbar, by Gmail's number for it or by its name. */
export const readersButton = (page: { doc: Document }, act: string): HTMLElement | null => page.doc.querySelector<HTMLElement>(`div.aeH [act="${act}"], div.aeH [title="${act}"]`);
/** An item of the menu that is up, by its words. */
export const menuItem = (page: { doc: Document }, words: string): HTMLElement | null =>
  [...page.doc.querySelectorAll<HTMLElement>('body > div[role="menu"] .J-N')].find((item) => !isShut(item.closest('[role="menu"]') as HTMLElement) && item.textContent!.trim() === words) ?? null;
