/**
 * Gmail's own label menu, on the page made for tests (page.ts has the rest
 * of that page): one for the list's toolbar, and for the reader's a new one
 * with every email that is opened.
 *
 * What was seen on real Gmail (2026-12-14 to 2026-12-25):
 * - The Labels button takes the mouse going down and up, also in the moment
 *   in which a row was ticked. The menu comes 12 to 36ms after it, right
 *   under body, and is kept in the page (display:none) once it was opened.
 *   Pressed with the menu open, the button closes it.
 * - The button says whether the menu counts as open (aria-expanded), in the
 *   list and in the reader, and says it anew within the press.
 * - A press on an item at the very point at which the button was pressed
 *   that opened the menu does nothing (0 of 8 at one point, 24 of 24 at two).
 * - It has a filter box (input.bqf), which has the focus while the menu is
 *   open, the labels (div.J-LC[role=menuitemcheckbox], the whole path in
 *   title, aria-checked "mixed" when only some of the conversations have
 *   it), a line, then Apply (hidden until it is needed), Create new (act 14)
 *   and Manage labels (act 78).
 * - Where on a label the mouse goes down and up decides, for one conversation
 *   as for several (2026-12-30): on its name, or on the item beside name and
 *   box, which is half of it, it is done at once and the menu closes; on its box (.J-LC-Jo) the box is ticked, the menu stays, and Apply
 *   does it. Closed without that, nothing was done.
 * - A press our engine makes is on the whole item: with one conversation that
 *   is done at once, with several it waits for Apply.
 * - With a word in the filter box the first label it leaves is lit up
 *   (.J-LC-JT), and Enter does what a press on its name does (2026-12-30).
 * - A label it does not show is found by writing into the filter box.
 * - The four categories are in it too. A conversation is in one at most
 *   here: a press on another moves it there, a press on the one it is in
 *   does nothing.
 * - Escape closes it, only in its own filter box and only while that has
 *   the focus. So does the mouse going down anywhere else.
 * - Closed for the first time, a menu comes back on show by itself, 65 to
 *   100ms later, always (2026-12-25: in the list once in the life of the
 *   page, in the reader once with every email). Its button goes on saying
 *   "closed", it says what it said before, nothing in it does anything, and
 *   neither Escape nor a click elsewhere takes it away. The next press on
 *   the button opens it like any other. What it says is right for the mail
 *   at hand within that very press (live round 13): it says what it said
 *   before it, and nothing old after it.
 * - Gmail counts that one as on show already. So it writes nothing over a
 *   display:none somebody else put on it: opened then, it is open and is
 *   not to be seen. (That was how a label came 1.8s late, with the third
 *   press.)
 * And now and then, by chance (`MenuHabits`): it comes late; opened soon
 * after a change it still says what was before (Q54); it comes back another
 * time too, sooner or later than that; and Gmail lets go of it at the Escape
 * with the menu still up (Q330).
 *
 * Harsher than what was seen: a press on a label goes by what the menu says
 * of it, and is for the conversations that are ticked at that moment,
 * whichever were when it opened. The menus of emails that were left stay in
 * the page as they were.
 */
import { CATEGORIES } from '../core/ops';
import type { ThreadId } from '../core/types';

export interface MenuHabits {
  /** The menu comes only a good while after its button was pressed. */
  lateMenu: number;
  /** Opened soon after a change, it says what was before that. */
  oldMenu: number;
  /** It comes back by itself after a later closing too, and sooner or later than after the first. */
  menuBack: number;
  /** At Escape Gmail lets go of it, and leaves it on the screen. */
  stuckMenu: number;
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
  /** It is the user's own hand that presses right now, and not our engine. */
  byHand(): boolean;
  /** Something nobody asked for was pressed or typed. */
  wrong(what: string): void;
  /** An item of Move to was picked: the mail goes there. */
  move(to: string): void;
  /** The style of this menu was written anew: whoever follows it hears what it was. */
  restyled(el: Element, was: string | null): void;
}

type State = 'true' | 'false' | 'mixed';

export class LabelMenu {
  private el: HTMLElement | null = null;
  /** Gmail counts it as open, and its button says so. It may be on show without that, and out of sight with it. */
  private open = false;
  /** Gmail has it on show, as far as Gmail knows: it writes the menu's display only when that changes. */
  private stands = false;
  /** It was closed once, and came back by itself after that. */
  private back = false;
  /** Each time it is opened or closed gets a number: what was still to come of the one before does not. */
  private turn = 0;
  /** What each label says, and of which conversations. */
  private states = new Map<string, State>();
  private of = '';
  /** With several conversations: what Apply is to do. */
  private asked = new Map<string, boolean>();
  /** Its button that was pressed last, and where the mouse was as that opened it. */
  private button: HTMLElement | null = null;
  private spot: Spot | null = null;

  /** `targets`: the conversations it is for, as they are at this moment. `each`: every button that comes on the page has a new menu. */
  constructor(
    private page: MenuPage,
    private targets: () => ThreadId[],
    private each = false,
  ) {
    page.doc.addEventListener('mousedown', (e) => {
      const at = e.target as Element | null;
      if (this.open && !this.el?.contains(at) && !at?.closest?.('.mw')) this.shut();
    });
  }

  /** A button that opens it is on the page. */
  has(button: HTMLElement): void {
    button.setAttribute('aria-expanded', 'false');
    if (!this.each) return;
    this.el = null;
    this.open = this.stands = this.back = false;
    this.turn++;
  }

  /** Its button was pressed, with the mouse there. */
  press(button: HTMLElement, spot: Spot): void {
    const { page } = this;
    this.button = button;
    if (this.open) return this.shut();
    this.spot = spot;
    this.counts(true);
    const me = ++this.turn;
    // (On show already, it is drawn in this very step.)
    if (this.stands) return this.up();
    page.after(page.chance(page.habits().lateMenu) ? page.between(200, 1500) : page.between(12, 36), () => me === this.turn && this.up());
  }

  /** Gmail counts it as open, or as closed. Its button says so. */
  private counts(open: boolean): void {
    this.open = open;
    this.button?.setAttribute('aria-expanded', String(open));
  }

  /** Gmail puts it on show, or takes it off. */
  private show(on: boolean): void {
    const el = this.el!;
    const was = el.getAttribute('style');
    const other = this.stands !== on;
    this.stands = on;
    if (!other) return;
    el.style.display = on ? '' : 'none';
    this.page.restyled(el, was);
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.open) this.shut();
  }

  private up(): void {
    const { page } = this;
    const el = (this.el ??= this.make());
    if (el.parentNode !== page.doc.body) page.doc.body.append(el);
    const ids = this.targets();
    const before = page.chance(page.habits().oldMenu);
    this.of = ids.join(' ');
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
    this.show(true);
    el.style.visibility = 'visible';
    this.focus(box);
  }

  /** Its filter box takes the focus. (A browser does not focus what is hidden. A document without one would, and it keeps what it worked out about an element until that element itself changes.) */
  private focus(box: HTMLElement): void {
    box.setAttribute('data-turn', `${this.turn} ${this.page.now}`);
    if (this.page.doc.defaultView!.getComputedStyle(box).visibility !== 'hidden') box.focus();
  }

  private shut(): void {
    const { page, el } = this;
    this.counts(false);
    const me = ++this.turn;
    if (!el) return;
    this.show(false);
    const box = this.box();
    if (page.doc.activeElement === box) box.blur();
    const ms = !this.back ? page.between(65, 101) : page.chance(page.habits().menuBack) ? page.between(50, 900) : null;
    this.back = true;
    if (ms === null) return;
    page.after(ms, () => {
      // (Opened again by then, or of an email that was left: that one comes back all the same.)
      if (el !== this.el) el.style.display = '';
      else if (me !== this.turn) return;
      else this.show(true);
      this.focus(box);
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
        if (page.doc.activeElement !== box || !this.open || el !== this.el) return;
        // Gmail lets go of it: nothing but its button closes this one any more.
        if (!page.chance(page.habits().stuckMenu)) return this.shut();
        this.counts(false);
        this.turn++;
      } else if (e.key === 'Enter' && this.open && el.querySelector('.J-LC-JT')) this.pressed(el.querySelector('.J-LC-JT')!.getAttribute('title')!, false);
      else page.wrong(`the key ${e.key} went into the filter box of Gmail's label menu`);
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
      if (el !== this.el) return page.wrong('the label menu of an email that was left');
      // The mouse is where it was as the menu opened: it only went up again after that press.
      if (!this.open || (e.clientX === this.spot?.x && e.clientY === this.spot.y)) return;
      const at = e.target as Element;
      if (it.classList.contains('J-LC')) this.pressed(it.getAttribute('title')!, at === it ? !page.byHand() && this.targets().length > 1 : !!at.closest('.J-LC-Jo'));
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
        .map(([label, state], i) => {
          const it = page.doc.createElement('div');
          it.className = 'J-LC' + (state === 'true' ? ' J-Ks-KO J-LC-JR-Jp' : '') + (text && !i ? ' J-LC-JT' : '');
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

  /** `waits`: for Apply. */
  private pressed(label: string, waits: boolean): void {
    const ids = this.targets();
    if (this.of !== ids.join(' ')) this.page.wrong("a label in Gmail's menu while that was for other mail");
    const on = this.states.get(label) !== 'true';
    // Gmail ignores what would take a conversation out of its category.
    const ignored = !on && CATEGORIES.has(label);
    if (!waits) {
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
