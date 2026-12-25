/**
 * Gmail's own label menu, on the page made for tests (page.ts has the rest
 * of that page): one for the list's toolbar, another for the reader's.
 *
 * What was seen on real Gmail (2026-12-14 to 2026-12-24):
 * - The Labels button takes the mouse going down and up. The menu comes 36ms
 *   after it in the list and 22ms after it in the reader, right under body,
 *   and is kept in the page (display:none) once it was opened. Pressed with
 *   the menu open, the button closes it.
 * - A press on an item at the very point at which the button was pressed
 *   that opened the menu does nothing (0 of 8 at one point, 24 of 24 at two).
 * - It has a filter box (input.bqf), which has the focus while the menu is
 *   open, the labels (div.J-LC[role=menuitemcheckbox], the whole path in
 *   title, aria-checked "mixed" when only some of the conversations have
 *   it), a line, then Apply (hidden until it is needed), Create new (act 14)
 *   and Manage labels (act 78).
 * - A press on a label (the mouse going down and up, and the click) is done
 *   at once with one conversation, and the menu closes. With several the
 *   menu stays, and its Apply does it.
 * - A label it does not show is found by writing into the filter box.
 * - The four categories are in it too. A conversation is in one at most
 *   here: a press on another moves it there, a press on the one it is in
 *   does nothing.
 * - Escape closes it, only in its own filter box and only while that has
 *   the focus. So does the mouse going down anywhere else.
 * And now and then, by chance (`MenuHabits`): it comes late; opened soon
 * after a change it still says what was before (Q54); closed, it comes back
 * for a moment; and Gmail lets go of it with the menu still up (Q330).
 *
 * Not seen, but what would explain that the menu once came only 1.8s after
 * the first of three presses (2026-12-25): the button takes no press for a
 * moment after a row was ticked, and the first menu in a tab has to be
 * loaded. And expected of the library it is made with: the button says
 * whether the menu counts as open (aria-expanded). It may be that it does
 * not (`muteButton`).
 *
 * Harsher than what was seen: a press on a label goes by what the menu says
 * of it, and is for the conversations that are ticked at that moment,
 * whichever were when it opened.
 */
import { CATEGORIES } from '../core/ops';
import type { ThreadId } from '../core/types';

export interface MenuHabits {
  /** The menu comes only a good while after its button was pressed. */
  lateMenu: number;
  /** Opened soon after a change, it says what was before that. */
  oldMenu: number;
  /** Closed, it comes back for a moment. */
  menuBack: number;
  /** At Escape Gmail lets go of it, and leaves it on the screen. */
  stuckMenu: number;
  /** Its button takes no press for a moment after a row was ticked. */
  numbButton: number;
  /** Its button does not say whether it is open. */
  muteButton: number;
  /** The first time in a tab it has to be loaded: it comes a second or two after its button was pressed, and again at once from then on. */
  slowFirst: number;
}

/** Where the mouse was in the window. */
export interface Spot {
  x: number;
  y: number;
}

/** What the menu needs of the page it is on. */
export interface MenuPage {
  readonly doc: Document;
  readonly now: number;
  after(ms: number, fn: () => void): void;
  between(lo: number, hi: number): number;
  chance(p: number): boolean;
  habits(): MenuHabits;
  /** The labels in the order Gmail lists them, and those among them it only shows when they are searched for. */
  labels(): readonly string[];
  tucked(label: string): boolean;
  /** The conversation has the label, or is in the category. `before`: before the last change, if that was just now. */
  has(id: ThreadId, label: string, before: boolean): boolean;
  /** Gmail makes the change. */
  change(label: string, on: boolean, ids: readonly ThreadId[]): void;
  /** Something nobody asked for was pressed or typed. */
  wrong(what: string): void;
  /** An item of Move to was picked: the mail goes there. */
  move(to: string): void;
}

type State = 'true' | 'false' | 'mixed';

export class LabelMenu {
  private el: HTMLElement | null = null;
  /** Gmail counts it as open. It may be on the screen without that, and out of sight with it. */
  private open = false;
  /** Each time it is opened or closed gets a number: what was still to come of the one before does not. */
  private turn = 0;
  /** What each label says. */
  private states = new Map<string, State>();
  /** With several conversations: what Apply is to do. */
  private asked = new Map<string, boolean>();
  /** Its button that was pressed last, and where the mouse was as that opened it. */
  private button: HTMLElement | null = null;
  private spot: Spot | null = null;
  /** The button takes no press until then. */
  private numb = 0;
  private mute: boolean;
  /** When it is loaded. Null: it was not asked for yet. */
  private loaded: number | null = null;

  /** `targets`: the conversations it is for, as they are at this moment. */
  constructor(
    private page: MenuPage,
    private targets: () => ThreadId[],
  ) {
    this.mute = page.chance(page.habits().muteButton);
    page.doc.addEventListener('mousedown', (e) => {
      const at = e.target as Element | null;
      if (this.open && !this.el?.contains(at) && !at?.closest?.('.mw')) this.shut();
    });
  }

  /** A button that opens it is on the page. */
  has(button: HTMLElement): void {
    if (!this.mute) button.setAttribute('aria-expanded', 'false');
  }

  /** A row was ticked, or its tick was taken off. */
  ticked(): void {
    const { page } = this;
    if (page.chance(page.habits().numbButton)) this.numb = page.now + page.between(10, 200);
  }

  /** Its button was pressed, with the mouse there. */
  press(button: HTMLElement, spot: Spot): void {
    const { page } = this;
    if (page.now < this.numb) return;
    this.button = button;
    if (this.open) return this.shut();
    this.spot = spot;
    this.counts(true);
    const me = ++this.turn;
    this.loaded ??= page.now + (page.chance(page.habits().slowFirst) ? page.between(600, 1800) : 0);
    const ms = page.chance(page.habits().lateMenu) ? page.between(200, 1500) : page.between(20, 45);
    page.after(Math.max(ms, this.loaded - page.now), () => me === this.turn && this.up());
  }

  /** Gmail counts it as open, or as closed. Its button says so. */
  private counts(open: boolean): void {
    this.open = open;
    if (!this.mute) this.button?.setAttribute('aria-expanded', String(open));
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.open) this.shut();
  }

  /** It is on the screen, as far as Gmail is concerned. */
  get shown(): boolean {
    return !!this.el && this.el.style.display !== 'none';
  }

  private up(): void {
    const { page } = this;
    const el = (this.el ??= this.make());
    if (el.parentNode !== page.doc.body) page.doc.body.append(el);
    const ids = this.targets();
    const before = page.chance(page.habits().oldMenu);
    this.asked.clear();
    this.states.clear();
    for (const label of page.labels()) {
      const n = ids.filter((id) => page.has(id, label, before)).length;
      this.states.set(label, n === 0 ? 'false' : n === ids.length ? 'true' : 'mixed');
    }
    const box = this.box();
    box.value = '';
    this.items();
    this.apply(false);
    el.style.display = '';
    el.style.visibility = 'visible';
    // (A browser does not focus what is hidden. A document without one would, and it keeps what it worked out about
    // an element until that element itself changes.)
    box.setAttribute('data-turn', String(this.turn));
    if (page.doc.defaultView!.getComputedStyle(box).visibility !== 'hidden') box.focus();
  }

  private shut(): void {
    const { page } = this;
    this.counts(false);
    const me = ++this.turn;
    if (!this.el) return;
    this.el.style.display = 'none';
    if (page.doc.activeElement === this.box()) this.box().blur();
    if (!page.chance(page.habits().menuBack)) return;
    page.after(page.between(50, 900), () => {
      if (me !== this.turn) return;
      this.el!.style.display = '';
      page.after(page.between(60, 250), () => {
        if (me === this.turn) this.el!.style.display = 'none';
      });
    });
  }

  private box(): HTMLInputElement {
    return this.el!.querySelector<HTMLInputElement>('input.bqf')!;
  }

  private make(): HTMLElement {
    const { page } = this;
    const el = page.doc.createElement('div');
    el.className = 'J-M agd aYO jQjAxd aX1';
    el.setAttribute('role', 'menu');
    el.style.cssText = 'user-select: none; left: 420px; top: 90px; display: none;';
    el.innerHTML = `
      <div class="fake-title">Label as:</div><div class="fake-find"><input class="bqf" type="text" aria-label="Label-as menu open"></div>
      <div class="J-M-Jz aXjCH"><div class="fake-labels"></div><div class="J-Kh"></div>
      <div class="J-JK" role="menuitem" style="display: none;"><div class="J-JK-Jz">Apply</div></div><div class="J-JK" role="menuitem" act="14"><div class="J-JK-Jz">Create new</div></div><div class="J-JK" role="menuitem" act="78"><div class="J-JK-Jz">Manage labels</div></div></div>`;
    const box = el.querySelector<HTMLInputElement>('input.bqf')!;
    box.addEventListener('input', () => page.after(page.between(5, 40), () => this.items()));
    box.addEventListener('keydown', (e) => {
      if (e.keyCode === 27) {
        if (page.doc.activeElement !== box || !this.open) return;
        // Gmail lets go of it: nothing it does closes this one any more.
        if (!page.chance(page.habits().stuckMenu)) return this.shut();
        this.counts(false);
        this.turn++;
      } else page.wrong(`the key ${e.key} went into the filter box of Gmail's label menu`);
    });
    // An item takes the mouse going down and up on it, and the click.
    let down: Element | null = null;
    let up: Element | null = null;
    const item = (e: Event): Element | null => (e.target as Element | null)?.closest?.('.J-LC, .J-JK') ?? null;
    el.addEventListener('mousedown', (e) => (down = item(e)));
    el.addEventListener('mouseup', (e) => (up = item(e)));
    el.addEventListener('click', (e) => {
      const it = item(e);
      const pressed = it && it === down && it === up;
      down = up = null;
      if (!pressed) return;
      const act = it.getAttribute('act');
      if (act) return page.wrong(`"${it.textContent}" in Gmail's label menu`);
      // The mouse is where it was as the menu opened: it only went up again after that press.
      if (!this.open || (e.clientX === this.spot?.x && e.clientY === this.spot.y)) return;
      if (it.classList.contains('J-LC')) this.pressed(it.getAttribute('title')!);
      else this.applied();
    });
    return el;
  }

  /** The labels that fit what stands in the filter box; with nothing in it, all that are not tucked away. */
  private items(): void {
    const { page } = this;
    const list = this.el!.querySelector('.fake-labels')!;
    const text = this.box().value.toLowerCase();
    list.replaceChildren(
      ...[...this.states]
        .filter(([label]) => (text ? label.toLowerCase().includes(text) : !page.tucked(label)))
        .map(([label, state]) => {
          const it = page.doc.createElement('div');
          it.className = 'J-LC' + (state === 'true' ? ' J-Ks-KO J-LC-JR-Jp' : '');
          it.setAttribute('role', 'menuitemcheckbox');
          it.setAttribute('title', label);
          it.setAttribute('aria-checked', state);
          it.innerHTML = '<div class="J-LC-Jz"><div class="J-LC-Jo J-J5-Ji"></div><div class="fake-name"></div></div>';
          it.querySelector('.fake-name')!.textContent = label.split('/').pop()!;
          return it;
        }),
    );
  }

  private apply(on: boolean): void {
    this.el!.querySelector<HTMLElement>('.J-JK:not([act])')!.style.display = on ? '' : 'none';
  }

  private pressed(label: string): void {
    const ids = this.targets();
    const on = this.states.get(label) !== 'true';
    // Gmail ignores what would take a conversation out of its category.
    const ignored = !on && CATEGORIES.has(label);
    if (ids.length < 2) {
      if (ids.length && !ignored) this.page.change(label, on, ids);
      return this.shut();
    }
    if (ignored) return;
    this.states.set(label, on ? 'true' : 'false');
    this.asked.set(label, on);
    this.items();
    this.apply(true);
  }

  private applied(): void {
    const ids = this.targets();
    for (const [label, on] of this.asked) if (ids.length) this.page.change(label, on, ids);
    this.shut();
  }
}
