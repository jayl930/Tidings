/**
 * Gmail's window for a new message, at the corner of the stand-in page: it
 * stands over whatever Gmail has on show, and stays as that changes. A page
 * has none until a scene opens it.
 *
 * What it goes by (lib/engine/browser.ts, lib/engine/popups.ts): Gmail keeps
 * a message that is being written in its address, "?compose=new" after the
 * view it is on, and takes that part along wherever it goes itself. The
 * window is a dialog with a text in it, outside Gmail's column.
 *
 * Harsher than what was seen, on purpose, where nothing is known: an address
 * without that part closes the window, and what was typed is lost (`lost`).
 */
const PART = 'compose=new';

/** What Gmail's page is to the window. */
export interface MessagePage {
  readonly doc: Document;
  /** Gmail's address, and what writes it anew. */
  at(): string;
  write(address: string): void;
}

export class MessageWindow {
  /** The texts that were in a window as it closed by itself. */
  readonly lost: string[] = [];
  private el: HTMLElement | null = null;

  constructor(private page: MessagePage) {}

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
    el.innerHTML = '<div class="aYF">New Message</div><div class="fake-message"><div role="textbox" contenteditable="true" g_editable="true" aria-label="Message Body" class="Am Al editable" tabindex="1"></div></div>';
    doc.body.append(el);
    this.page.write(`${this.page.at()}${this.page.at().includes('?') ? '&' : '?'}${PART}`);
    this.text!.focus();
  }

  /** The user makes it as small as its title, or as it was. */
  small(on: boolean): void {
    if (!this.el) return;
    if (on) this.text!.blur();
    this.el.querySelector<HTMLElement>('.fake-message')!.style.display = on ? 'none' : '';
    this.el.style.height = on ? '30px' : '200px';
    if (!on) this.text!.focus();
  }

  /** Gmail's address is another one. */
  moved(): void {
    if (!this.el || this.page.at().includes(PART)) return;
    this.lost.push(this.text!.textContent ?? '');
    this.el.remove();
    this.el = null;
  }
}
