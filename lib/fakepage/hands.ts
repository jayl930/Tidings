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
 * does for the rest. What _ does to ticked rows is not known: nothing here. The
 * two entries for a star under More were seen since (round 20): what they do is
 * in page.ts. Of the two the one that does not apply is there, and not shown.
 * How Snooze's comes and goes was seen since (round 19). How that of More is
 * hidden while it is closed was not: a scene says it (shut.ts).
 *
 * The menu of More takes no focus: its button has that from the press on, and
 * hears the keys for it. Escape closes it only with the focus there (live in
 * 1.0.511). Taken to be the same: the arrows and Enter. With the menu closed
 * Enter and the space bar on that button open it, as on any.
 */
import type { ThreadId } from '../core/types';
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
  /** This conversation has a star. */
  starred(id: ThreadId): boolean;
  /** These get a star, or lose it, by the menu. */
  stars(on: boolean, ids: readonly ThreadId[]): void;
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
  ['Mark as important', null],
  ['Mark as not important', null],
  ['<div class="vObQUe"></div>Mute', 'Conversation muted.'],
  ['Print', null],
  ['Add star', null],
  ['Remove star', null],
];
/** Gmail's own numbers for those two. They have no `act`, and no mark in them. */
const STAR_ITEMS: [words: string, jslog: string, on: boolean][] = [
  ['Add star', '56746; u014N:cOuCgd,xr6bB', true],
  ['Remove star', '56754; u014N:cOuCgd,xr6bB', false],
];
/** Those two change mail with an Undo of their own. (That Gmail has them there is known; by what, and which is on show when, was not looked up: nothing in them tells.) */
const IMPORTANCE = new Map([['Mark as important', true], ['Mark as not important', false]]);
const starItem = (item: Element) => STAR_ITEMS.find(([words]) => item.textContent === words);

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
      this.stars(el);
      open(el, doc.body);
      this.stand();
      this.light(0);
      // (Gmail writes its place on it again as it gets the focus, and once more a moment later. When it does so is a guess: such a menu was seen at a place of its own for one frame, live round 18.)
      el.addEventListener('focus', () => this.stand(), { once: true });
      el.focus();
      if (!this.anew) this.page.after(this.page.between(5, 60), () => me === this.turn && this.up && this.stand(true));
    });
  }

  /** The entries for a star: the one that applies to the mail is on show, and the other is not. */
  private stars(el: HTMLElement): void {
    for (const item of el.children) {
      const it = starItem(item);
      if (!it) continue;
      const off = this.for.every((id) => this.page.starred(id) === it[2]);
      item.classList.toggle('J-N-JE', off);
      if (off) item.setAttribute('aria-hidden', 'true');
      else item.removeAttribute('aria-hidden');
      (item as HTMLElement).style.display = off ? 'none' : '';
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
    const star = item && !item.classList.contains('J-N-JE') ? starItem(item) : undefined;
    this.shut();
    if (star) this.page.stars(star[2], this.for);
    const important = IMPORTANCE.get(item?.textContent ?? '');
    if (important !== undefined) this.page.marks(important, this.for);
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
    for (const item of el.children) {
      const it = starItem(item);
      if (it) item.setAttribute('jslog', it[1]);
    }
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
    if (e.key === 'ArrowDown') this.light(Math.min(lit + 1, all.filter((item) => !item.classList.contains('J-N-JE')).length - 1));
    else if (e.key === 'ArrowUp') this.light(Math.max(lit - 1, 0));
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
