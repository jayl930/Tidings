/**
 * The search box in Gmail's top bar, on the page made for tests. Gmail
 * writes the words of a search into it when its address comes to be that
 * search's, whoever sent it there, and empties it when it goes on to a
 * list that is none (live 2026-12-23). It empties it as well when it is
 * sent to a conversation by its id: three letters typed there and not sent
 * were gone after that (live 2026-12-25).
 *
 * As Gmail builds it: form with input[name="q"], the input absolute in a box
 * that has no height of its own, and buttons that go by their place: Back
 * (hidden), the search options, the one that empties the box, there while
 * something is in it, and Search. Harsher than what was seen, for it was
 * not looked up: it writes also over what is just being typed there, and
 * what it searches for is what it heard was typed (the event that says so),
 * not what stands in the box. Its suggestions open at that event, while the
 * caret is in the box, and as the box gets the focus. The button that
 * empties it does no more than that: Gmail's address stays, with the results
 * on show, and the searches made lately open below the box (live 2026-12-25).
 *
 * / is Gmail's key for it. How long the caret takes to get there was not looked
 * up: a scene says so (`keyMs`), and without that nothing comes of the key.
 */
import { focusOn } from '../engine/press';

export class SearchBox {
  readonly form: HTMLFormElement;
  readonly input: HTMLInputElement;
  /** The words of the search Gmail's address names, as it last wrote them there. */
  says = '';
  /** What is in it for all Gmail knows: what it wrote there, or heard was typed. */
  knows = '';
  /** Gmail's suggestions are open below it, and how many times they were opened. */
  suggests = false;
  opened = 0;
  /** The box has the caret so long after / was pressed. */
  keyMs: number | null = null;

  /** `search`: the user sent the box off with these words in it. */
  constructor(doc: Document, search: (words: string) => void, page: { keys(): boolean; after(ms: number, fn: () => void): void }) {
    doc.addEventListener('keydown', (e) => {
      if (this.keyMs === null || e.key !== '/' || !page.keys() || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
      page.after(this.keyMs, () => focusOn(this.input));
    });
    const form = (this.form = doc.createElement('form'));
    form.setAttribute('role', 'search');
    form.innerHTML = `<button type="button" aria-label="Back to list" style="display: none;"></button><div class="fake-words"><div><input name="q" type="text" placeholder="Search mail" aria-label="Search mail" autocomplete="off" value=""></div></div><button type="button" aria-label="Advanced search options"></button><button type="button" aria-label="Clear search" style="display: none;"></button><button type="submit" aria-label="Search mail"></button>`;
    this.input = form.querySelector('input')!;
    this.input.addEventListener('input', () => {
      this.knows = this.input.value;
      this.clearer();
      if (doc.activeElement === this.input) this.suggest();
    });
    this.input.addEventListener('focus', () => this.suggest());
    this.input.addEventListener('blur', () => (this.suggests = false));
    form.querySelector('[aria-label="Clear search"]')!.addEventListener('click', () => {
      this.write('');
      focusOn(this.input);
      this.suggest();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.suggests = false;
      if (this.knows.trim()) search(this.knows.trim());
    });
  }

  /** Gmail writes these words into it, whatever is in it. */
  write(words: string): void {
    this.input.value = this.knows = words;
    this.suggests = false;
    this.clearer();
  }

  private suggest(): void {
    this.suggests = true;
    this.opened++;
  }

  private clearer(): void {
    // (The tab was loaded anew while Gmail was on its way to a search: the page is gone.)
    const x = this.form.querySelector<HTMLElement>('[aria-label="Clear search"]');
    if (x) x.style.display = this.input.value ? '' : 'none';
  }
}
