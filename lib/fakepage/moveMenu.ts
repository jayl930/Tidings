/**
 * Gmail's menu Move to, on the page made for tests (page.ts has the rest of
 * that page). It is the user's: nothing of ours ever presses anything in it,
 * hides it or takes the focus from it, and it is only opened from here for a
 * user who asked for it (lib/engine/act/gmails.ts).
 *
 * What was seen on real Gmail (2026-12-14 to 2026-12-25): it is a menu of
 * the same make as the label menu, right under body, with a filter box that
 * takes the focus when it comes. Gmail's own key v brings it, after 19ms. It
 * has the class aX2 where the label menu has aX1, its folders are
 * div.J-N[act="76"], and it has no Apply. Escape in its filter box closes it.
 *
 * By its button it is up within the press, and its filter box has the focus
 * then (round 17: put back in that same step, the focus was gone from it for
 * good, and Escape did nothing). And Gmail writes the menu's own place on it
 * once more a moment later: one that was put elsewhere stood wrong for 60ms.
 * (When Gmail does that is a guess.) Escape within 150ms of its coming closes it,
 * and 55ms later it is back on show by itself, with the keys in its filter box:
 * Gmail counts it as closed, no further Escape does anything to it, and the next
 * press opens it as ever (2026-12-26; that last is how the label menu does it).
 * Letters leave the folders that have them
 * in their name, and Enter takes the first.
 */
import type { MenuPage } from './labelMenu';
import { asSeen, firstOpened, menuLeft } from './shut';

/** An Escape sooner than this after it came does not close it for good, ms, and so long after it the menu is back. */
const HASTY_MS = 150;
const BACK_MS = 55;

export class MoveMenu {
  private el: HTMLElement | null = null;
  private open = false;
  private turn = 0;
  /** When it came. */
  private since = 0;

  constructor(private page: MenuPage) {
    // (It is in the page from the start, and nothing says yet that it is a menu.)
    page.after(0, () => {
      if (!asSeen(page.doc) || this.el) return;
      this.el = this.make();
      this.el.className = 'J-M agd aYO';
      this.el.removeAttribute('role');
      page.doc.body.append(this.el);
    });
    page.doc.addEventListener('mousedown', (e) => {
      if (this.open && !this.el?.contains(e.target as Element | null)) this.shut();
    });
  }

  /** The user asked for it. `button`: with the mouse on its button, and not by its key. */
  press(button = false): void {
    if (this.open) return this.shut();
    this.open = true;
    const me = ++this.turn;
    if (button) return this.up();
    this.page.after(this.page.between(15, 25), () => me === this.turn && this.up());
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.open) this.shut();
  }

  private up(): void {
    const { doc } = this.page;
    const el = (this.el ??= this.make());
    this.since = this.page.now;
    firstOpened(doc);
    if (el.parentNode !== doc.body) doc.body.append(el);
    el.classList.add('jQjAxd', 'aX2');
    el.setAttribute('role', 'menu');
    if (asSeen(doc)) el.style.width = '376px';
    el.style.display = '';
    el.style.visibility = 'visible';
    this.stand();
    const me = this.turn;
    this.page.after(this.page.between(5, 60), () => me === this.turn && this.stand());
    const box = el.querySelector<HTMLInputElement>('input.bqf')!;
    box.value = '';
    this.filter();
    // (A browser does not focus what is hidden: labelMenu.ts says why it is worked out anew here.)
    box.setAttribute('data-turn', String(this.turn));
    if (doc.defaultView!.getComputedStyle(box).visibility !== 'hidden') box.focus();
  }

  /** Where Gmail has it: at its own button. */
  private stand(): void {
    const el = this.el!;
    const was = el.getAttribute('style');
    el.style.left = menuLeft(this.page.doc);
    el.style.top = '90px';
    this.page.restyled(el, was);
  }

  /** The folders that go with what stands in its box. */
  private filter(): HTMLElement[] {
    const words = this.el!.querySelector<HTMLInputElement>('input.bqf')!.value.toLowerCase();
    const items = [...this.el!.querySelectorAll<HTMLElement>('.J-N')];
    for (const it of items) it.style.display = it.textContent!.toLowerCase().includes(words) ? '' : 'none';
    return items.filter((it) => it.style.display !== 'none');
  }

  /** Closed again too soon after it came, it comes back by itself. */
  private escaped(): void {
    const soon = this.page.now - this.since < HASTY_MS;
    this.shut();
    const me = this.turn;
    if (soon) this.page.after(BACK_MS, () => me === this.turn && this.back());
  }

  private back(): void {
    const el = this.el!;
    const was = el.getAttribute('style');
    el.style.display = '';
    this.page.restyled(el, was);
    const box = el.querySelector<HTMLInputElement>('input.bqf')!;
    box.setAttribute('data-turn', `${this.turn} back`);
    if (this.page.doc.defaultView!.getComputedStyle(box).visibility !== 'hidden') box.focus();
  }

  private shut(): void {
    this.open = false;
    this.turn++;
    if (!this.el) return;
    if (asSeen(this.page.doc)) this.page.after(18, () => this.open || this.hide());
    else this.hide();
    if (this.el.contains(this.page.doc.activeElement)) (this.page.doc.activeElement as HTMLElement).blur();
  }

  private hide(): void {
    const was = this.el!.getAttribute('style');
    this.el!.style.display = 'none';
    this.page.restyled(this.el!, was);
  }

  private make(): HTMLElement {
    const { doc } = this.page;
    const el = doc.createElement('div');
    el.className = 'J-M agd aYO jQjAxd aX2';
    el.setAttribute('role', 'menu');
    el.style.cssText = 'user-select: none; left: 380px; top: 90px; display: none;';
    el.innerHTML = `
      <div class="fake-title">Move to:</div><div class="fake-find"><input class="bqf" type="text" aria-label="Move to menu open"></div>
      <div class="J-M-Jz aXjCH">${this.page.labels().map(() => '<div class="J-N" role="menuitem" act="76"><div class="J-N-Jz"></div></div>').join('')}<div class="J-Kh"></div>
      <div class="J-N" role="menuitem" act="9"><div class="J-N-Jz">Spam</div></div><div class="J-N" role="menuitem" act="10"><div class="J-N-Jz">Trash</div></div></div>`;
    this.page.labels().forEach((label, i) => {
      const item = el.querySelectorAll('div.J-N[act="76"]')[i]!;
      item.setAttribute('title', label);
      item.firstElementChild!.textContent = label;
    });
    el.addEventListener('keydown', (e) => {
      if (!this.open || doc.activeElement !== e.target) return;
      if (e.keyCode === 27) this.escaped();
      const first = e.keyCode === 13 && this.filter()[0];
      if (!first) return;
      this.shut();
      this.page.move(first.textContent!.trim());
    });
    el.addEventListener('input', () => this.filter());
    // An item is taken as the mouse goes up on it. (By a user: a click with nothing before it is nobody's.)
    let down: Element | null = null;
    const at = (e: Event): Element | null => (e.target as Element | null)?.closest('.J-N') ?? null;
    let taken = false;
    el.addEventListener('mousedown', (e) => {
      down = at(e);
      taken = false;
    });
    el.addEventListener('mouseup', (e) => {
      if (!down || down !== at(e)) return;
      taken = true;
      const to = down.textContent!.trim();
      this.shut();
      this.page.move(to);
    });
    el.addEventListener('click', (e) => {
      const item = at(e);
      if (item && !taken) this.page.wrong(`"${item.textContent}" in Gmail's menu Move to`);
    });
    return el;
  }
}
