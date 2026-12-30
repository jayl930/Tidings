/**
 * The words at the foot of the panel for an inbox that is not known in
 * full: the counts above are of a part of it. It stands over the card about
 * Gmail's shortcuts, and not on the rail. Of a long inbox only the newest part
 * is read, and opening a bundle brings its older mail: the words say that. Of
 * one whose read did not come to its end they say what helps. While a tab reads
 * an inbox that nobody ever noted, the counts are of a part of it too, and
 * grow: the words say so, and ask for nothing.
 */
import { el } from './el';

/** So many of the inbox are counted, of so many (null: Gmail does not say how many). */
export interface CoverageState {
  seen: number;
  total: number | null;
  /** That is as much as is read of a long inbox. Left out: the rest is just being read, and there is nothing to be done about it. */
  most?: boolean;
}

export const COVERAGE_CSS = `
.coverage { margin: 0 10px 6px; padding: 8px 10px; border-radius: var(--r-m); background: var(--bg-sunk); color: var(--ink-2); font-size: 12px; }
.rail .coverage { display: none; }
`;

export class Coverage {
  private box: HTMLElement;

  /** `list`: it stands after it. */
  constructor(private list: HTMLElement) {
    this.box = el(list.ownerDocument, 'div', 'coverage');
  }

  /** Null: all of the inbox is counted, or it is just being read. */
  render(state: CoverageState | null): void {
    if (!state) return this.box.remove();
    const { seen, most } = state;
    const part = `${seen} of ${state.total ?? 'many'} inbox emails.`;
    const says = most ? `Showing the newest ${part} Open a bundle for its older ones.` : `Counting ${part}${most === undefined ? '' : ' Refresh to count all.'}`;
    if (this.box.textContent !== says) this.box.textContent = says;
    if (!this.box.isConnected) this.list.after(this.box);
  }
}
