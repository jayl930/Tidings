/**
 * Gmail's window for a new message, at the corner of the stand-in page: it
 * stands over whatever Gmail has on show, and stays as that changes. A page
 * has none until a scene opens it.
 *
 * What it goes by (lib/engine/browser.ts, lib/engine/popups.ts): Gmail keeps
 * a message that is being written in its address, "?compose=new" after the
 * view it is on. The window is a dialog with a text in it, outside Gmail's column.
 * Asked for by the user (the key c, Gmail's Compose button, the address with
 * that part) it is there after 0.1 to 1 s, and the caret stands at who it goes
 * to. That is only so where a scene says how long it takes (`comes`): without
 * it nothing asks for one but the scene itself.
 *
 * That part, read in an address Gmail is sent to, asks for a message: where the
 * view has to be loaded (any but the inbox's list, which it has at hand) another
 * window comes up beside the one that is open (`twice`). An address without it
 * leaves the window alone, and Gmail writes its part back into it a little
 * later (live 2027-01-01, with and without Tidings).
 *
 * The window and its fields stay the same elements, with their text, wherever
 * Gmail goes. The caret does not stay in them (page.ts, `caretGoes`).
 */
import { cleanHash } from '../engine/dom';

const PART = 'compose=new';
/** How long after Gmail was sent somewhere its part is in the address again (1-2 s). */
const AGAIN_MS = 1_000;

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
  /** It was sent there by the engine. */
  ours(): boolean;
}

export class MessageWindow {
  /** The addresses that had Gmail open another window beside the one that was open. */
  readonly twice: string[] = [];
  private el: HTMLElement | null = null;
  /** The view Gmail's address was at last. */
  private on = '';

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
    this.names();
    this.text!.focus();
  }

  /** Gmail writes its part into the address. */
  private names(): void {
    const at = this.page.at();
    if (this.el && !at.includes(PART)) this.page.write(`${at}${at.includes('?') ? '&' : '?'}${PART}`);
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
    const at = this.page.at();
    const [asks, was] = [at.includes(PART), this.on];
    this.on = cleanHash(at);
    if (!this.el) return void (asks && this.asked());
    if (!asks) this.page.after(AGAIN_MS, () => this.names());
    else if (this.on !== was && this.on !== 'inbox' && this.page.ours()) this.twice.push(at);
  }
}
