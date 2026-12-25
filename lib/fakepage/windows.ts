/**
 * The windows Gmail opens over its page, on the page made for tests: its
 * help of keyboard shortcuts, and a question with two buttons ("Discard
 * draft?").
 *
 * - ? opens the help, wherever the user is, and closes it again; so does
 *   Escape. It covers the page, takes no focus and has no role (live round
 *   16: Escape has to reach Gmail with the focus wherever it was). Its class,
 *   div.wa right under body, is taken from Gmail's page as it was known
 *   before, and what a letter does while it is up is not known: here Gmail
 *   takes no notice of the help, and the letter does what it does without.
 * - The question has the role of a dialog, stands in the middle, and its
 *   first button has the focus. Escape closes it, and nothing is done.
 *
 * (On a page without a layout each covers the window.)
 */
export interface WindowsPage {
  readonly doc: Document;
  /** Gmail's keys are turned on. */
  keys(): boolean;
}

const typedIn = (at: EventTarget | null): boolean => !!(at as Element | null)?.closest?.('input, textarea, [contenteditable="true"]');

export class Windows {
  private help: HTMLElement | null = null;
  private asked: HTMLElement | null = null;

  constructor(private page: WindowsPage) {
    page.doc.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') return this.close();
      if (e.key === '?' && page.keys() && !typedIn(e.target)) return this.help ? this.close() : this.explain();
    });
  }

  /** What is up: the help, a question, or nothing. */
  get up(): 'help' | 'question' | null {
    return this.asked ? 'question' : this.help ? 'help' : null;
  }

  /** The help comes up. */
  explain(): void {
    this.help = this.put('<div class="wa"><div class="w9"><div class="wg">Keyboard shortcuts</div><span role="link" class="we">Close</span></div></div>');
    this.help.style.cssText = 'position: fixed; inset: 0; z-index: 1000; background: rgba(0, 0, 0, .8); color: #fff;';
  }

  /** Gmail asks something. */
  ask(words: string): void {
    this.asked = this.put(`<div class="Kj-JD" role="alertdialog" tabindex="0"><span class="Kj-JD-K7">${words}</span><button name="ok">OK</button><button name="cancel">Cancel</button></div>`);
    this.asked.style.cssText = 'position: fixed; left: 40%; top: 40%; width: 20%; height: 20%; background: #fff;';
    for (const b of this.asked.querySelectorAll('button')) b.addEventListener('click', () => this.close());
    this.asked.querySelector('button')!.focus();
  }

  private put(html: string): HTMLElement {
    const { doc } = this.page;
    doc.body.insertAdjacentHTML('beforeend', html);
    const el = doc.body.lastElementChild as HTMLElement;
    if (el.getBoundingClientRect().height) return el;
    const [w, h] = [doc.defaultView?.innerWidth ?? 0, doc.defaultView?.innerHeight ?? 0];
    el.getBoundingClientRect = () => ({ left: 0, top: 0, right: w, bottom: h, width: w, height: h }) as DOMRect;
    return el;
  }

  /** What is up last closes. */
  close(): void {
    if (this.asked) {
      this.asked.remove();
      this.asked = null;
    } else {
      this.help?.remove();
      this.help = null;
    }
  }
}
