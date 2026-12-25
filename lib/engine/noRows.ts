/**
 * What our list says while the bundle on screen has no mail, or all mail of
 * a label none: the words Gmail puts there, at their place and in their look
 * (its own classes). So it is in the structure in use, where the list is
 * Gmail's own (looked at on 2026-12-25, e2e/v2-view-all.mjs):
 *
 * - A bundle with nothing in it says so. "View all" of it goes on saying so
 *   until the first page is there, and then has rows, or still these words.
 *   Nothing grey stands there meanwhile, there or here.
 * - In Gmail's own words, in the user's language, once a search of ours has
 *   found nothing in this tab. Before that nobody has seen them, and they
 *   are what Gmail says in English.
 */
export const SAYS = 'No messages matched your search. Try using search options such as sender, date, size and more.';

export class NoRows {
  private el: HTMLElement | null = null;

  /** Under the rows of the list whose rows are in `body`. `says` null: there are rows, or it is not for us to say. */
  show(body: HTMLElement, says: string | null): void {
    if (says === null) return this.stop();
    const table = body.closest('table')!;
    this.el ??= make(body.ownerDocument);
    const cell = this.el.querySelector('td')!;
    if (cell.textContent !== says) cell.textContent = says;
    if (table.nextElementSibling !== this.el) table.after(this.el);
  }

  stop(): void {
    this.el?.remove();
  }
}

function make(doc: Document): HTMLElement {
  const table = doc.createElement('table');
  table.className = 'cf TB';
  const row = table.appendChild(doc.createElement('tbody')).appendChild(doc.createElement('tr'));
  row.className = 'TD';
  row.appendChild(doc.createElement('td')).className = 'TC';
  return table;
}
