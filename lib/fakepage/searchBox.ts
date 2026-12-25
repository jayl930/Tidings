/**
 * The search box in Gmail's top bar, on the page made for tests. Gmail
 * writes the words of a search into it when its address comes to be that
 * search's, whoever sent it there, and empties it when it goes on to a
 * list that is none (live 2026-12-23).
 *
 * As Gmail builds it: form with input[name="q"], the input absolute in a box
 * that has no height of its own, and buttons that go by their place: Back
 * (hidden), the search options, the one that empties the box, there while
 * something is in it, and Search. Harsher than what was seen, for it was
 * not looked up: it writes also over what is just being typed there.
 */
export class SearchBox {
  readonly form: HTMLFormElement;
  readonly input: HTMLInputElement;
  /** The words of the search Gmail's address names, as it last wrote them there. */
  says = '';

  /** `search`: the user sent the box off with these words in it. */
  constructor(doc: Document, search: (words: string) => void) {
    const form = (this.form = doc.createElement('form'));
    form.setAttribute('role', 'search');
    form.innerHTML = `<button type="button" aria-label="Back to list" style="display: none;"></button><div class="fake-words"><div><input name="q" type="text" placeholder="Search mail" aria-label="Search mail" autocomplete="off" value=""></div></div><button type="button" aria-label="Advanced search options"></button><button type="button" aria-label="Clear search" style="display: none;"></button><button type="submit" aria-label="Search mail"></button>`;
    this.input = form.querySelector('input')!;
    this.input.addEventListener('input', () => this.clearer());
    form.querySelector('[aria-label="Clear search"]')!.addEventListener('click', () => this.write(''));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.input.value.trim()) search(this.input.value.trim());
    });
  }

  /** Gmail writes these words into it, whatever is in it. */
  write(words: string): void {
    this.input.value = words;
    this.clearer();
  }

  private clearer(): void {
    this.form.querySelector<HTMLElement>('[aria-label="Clear search"]')!.style.display = this.input.value ? '' : 'none';
  }
}
