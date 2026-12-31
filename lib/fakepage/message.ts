/**
 * Gmail's window for a new message, at the corner of the stand-in page: it
 * stands over whatever Gmail has on show, and stays as that changes. A page
 * has none until a scene opens it.
 *
 * What it goes by (lib/engine/browser.ts, lib/engine/popups.ts): Gmail keeps
 * a message that is being written in its address, "?compose=new" after the
 * view it is on, and takes that part along wherever it goes itself. The
 * window is a dialog with a text in it, outside Gmail's column.
 * Asked for by the user (the key c, Gmail's Compose button, the address with
 * that part) it is there after 0.1 to 1 s, and the caret stands at who it goes
 * to. That is only so where a scene says how long it takes (`comes`): without
 * it nothing asks for one but the scene itself.
 *
 * Harsher than what was seen, on purpose, where nothing is known: an address
 * without that part closes the window, and what was typed is lost (`lost`).
 *
 * The window and its fields stay the same elements, with their text, wherever
 * Gmail goes. The caret does not stay in them (page.ts, `caretGoes`).
 */
const PART = 'compose=new';

/** What Gmail's page is to the window. */
export interface MessagePage {
  readonly doc: Document;
  /** Gmail's keys are turned on. */
  keys(): boolean;
  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void;
  /** Gmail's address, and what writes it anew. */
  at(): string;
  write(address: string): void;
}

export class MessageWindow {
  /** The texts that were in a window as it closed by itself. */
  readonly lost: string[] = [];
  private el: HTMLElement | null = null;

  /** The user can ask for one, and it is there after this long. Infinity: it never comes. */
  comes: number | null = null;
  /** How often it was asked for in a window of the browser's own (Shift and c): nothing of that is seen on this page. */
  apart = 0;

  constructor(private page: MessagePage) {
    const { doc } = page;
    doc.addEventListener('keydown', (e) => {
      if (this.comes === null || !page.keys() || e.key.toLowerCase() !== 'c' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      if (e.shiftKey) this.apart++;
      else this.asked();
    });
    doc.addEventListener('click', (e) => void ((e.target as Element | null)?.closest?.('.T-I-KE') && this.asked()));
  }

  /** The user asks for one: the caret is at who it goes to once it is there. */
  private asked(): void {
    if (this.comes === null || this.comes === Infinity) return;
    this.page.after(this.comes, () => {
      if (!this.el) this.open();
      this.to!.focus();
    });
  }

  /** Who the message goes to. */
  get to(): HTMLInputElement | null {
    return this.el?.querySelector('input') ?? null;
  }

  /** The text that is being written. Null: no window is open. */
  get text(): HTMLElement | null {
    return this.el?.querySelector<HTMLElement>('.Am') ?? null;
  }

  /** The user opens it: the caret is in the text. */
  open(): void {
    const { doc } = this.page;
    const el = (this.el = doc.createElement('div'));
    el.className = 'AD';
    el.setAttribute('role', 'dialog');
    el.style.cssText = 'position:fixed;right:20px;bottom:0;width:300px;height:200px;background:#fff';
    el.innerHTML = '<div class="aYF">New Message</div><div class="fake-message M9"><input class="agP" type="text" role="combobox" aria-label="To recipients"><div role="textbox" contenteditable="true" g_editable="true" aria-label="Message Body" class="Am Al editable" tabindex="1"></div></div>';
    doc.body.append(el);
    if (!this.page.at().includes(PART)) this.page.write(`${this.page.at()}${this.page.at().includes('?') ? '&' : '?'}${PART}`);
    this.text!.focus();
  }

  /** This is one of its fields. */
  holds(at: Element | null): boolean {
    return !!this.el?.contains(at);
  }

  /** The user makes it as small as its title, or as it was. */
  small(on: boolean): void {
    if (!this.el) return;
    if (on) for (const box of [this.text!, this.to!]) box.blur();
    this.el.querySelector<HTMLElement>('.fake-message')!.style.display = on ? 'none' : '';
    this.el.style.height = on ? '30px' : '200px';
    if (!on) this.text!.focus();
  }

  /** Gmail's address is another one. */
  moved(): void {
    if (!this.el && this.page.at().includes(PART)) return this.asked();
    if (!this.el || this.page.at().includes(PART)) return;
    this.lost.push(this.text!.textContent ?? '');
    this.el.remove();
    this.el = null;
  }
}
