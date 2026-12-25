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
 */
import type { MenuPage } from './labelMenu';

export class MoveMenu {
  private el: HTMLElement | null = null;
  private open = false;
  private turn = 0;

  constructor(private page: MenuPage) {
    page.doc.addEventListener('mousedown', (e) => {
      if (this.open && !this.el?.contains(e.target as Element | null)) this.shut();
    });
  }

  /** The user asked for it. */
  press(): void {
    if (this.open) return this.shut();
    this.open = true;
    const me = ++this.turn;
    this.page.after(this.page.between(15, 25), () => me === this.turn && this.up());
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.open) this.shut();
  }

  private up(): void {
    const { doc } = this.page;
    const el = (this.el ??= this.make());
    if (el.parentNode !== doc.body) doc.body.append(el);
    el.style.display = '';
    el.style.visibility = 'visible';
    const box = el.querySelector<HTMLInputElement>('input.bqf')!;
    box.value = '';
    // (A browser does not focus what is hidden: labelMenu.ts says why it is worked out anew here.)
    box.setAttribute('data-turn', String(this.turn));
    if (doc.defaultView!.getComputedStyle(box).visibility !== 'hidden') box.focus();
  }

  private shut(): void {
    this.open = false;
    this.turn++;
    if (!this.el) return;
    this.el.style.display = 'none';
    if (this.el.contains(this.page.doc.activeElement)) (this.page.doc.activeElement as HTMLElement).blur();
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
      if (e.keyCode === 27 && this.open && doc.activeElement === e.target) this.shut();
    });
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
