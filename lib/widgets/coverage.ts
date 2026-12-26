/**
 * The words at the foot of the panel for an inbox that is not known in
 * full: the counts above are of a part of it. It is the note of the
 * structure in use (ui/panel/Panel.tsx, Coverage), in the same words, look
 * and place: over the card about Gmail's shortcuts, and not on the rail.
 * Where Gmail has fewer than 100 emails on a page, more fit into the pages
 * that are read once it has 100: that is the tip, and leads to the setting.
 * While a tab reads an inbox that nobody ever noted, the counts are of a part
 * of it too, and grow: the words say so, and ask for nothing.
 */
import { el } from './el';

/** So many of the inbox are counted, of so many (null: Gmail does not say how many), and Gmail has `size` on a page. */
export interface CoverageState {
  seen: number;
  total: number | null;
  /** Left out: the rest is just being read, and there is nothing to be done about it. */
  size?: number;
}

/** The most Gmail can have on a page. */
const MOST = 100;

export const COVERAGE_CSS = `
.coverage { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin: 0 10px 6px; padding: 8px 10px; border-radius: var(--r-m); background: var(--bg-sunk); color: var(--ink-2); font-size: 12px; }
.coverage span { flex: 1 1 auto; }
.coverage .tip { flex-basis: 100%; color: var(--ink-3); font-size: 11.5px; text-decoration: none; }
.coverage .tip:hover { text-decoration: underline; }
.rail .coverage { display: none; }
`;

export class Coverage {
  private box: HTMLElement;
  private words: HTMLElement;
  private tip: HTMLAnchorElement;

  /** `list`: it stands after it. */
  constructor(private list: HTMLElement) {
    const doc = list.ownerDocument;
    this.words = el(doc, 'span', '');
    this.tip = el(doc, 'a', 'tip', "Tip: set Gmail's page size to 100");
    this.tip.href = '#settings/general';
    this.tip.title = 'Gmail Settings → General → Maximum page size';
    this.box = el(doc, 'div', 'coverage', this.words);
  }

  /** Null: all of the inbox is counted, or it is just being read. */
  render(state: CoverageState | null): void {
    if (!state) return this.box.remove();
    const { size } = state;
    const says = `Counting ${state.seen} of ${state.total ?? 'many'} inbox emails.${size === undefined ? '' : ' Refresh to count all.'}`;
    if (this.words.textContent !== says) this.words.textContent = says;
    if (size === undefined || size >= MOST) this.tip.remove();
    else if (!this.tip.isConnected) this.box.append(this.tip);
    if (!this.box.isConnected) this.list.after(this.box);
  }
}
