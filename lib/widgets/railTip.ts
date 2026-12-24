/**
 * The name of a bundle beside its mark on the folded rail, while the mouse
 * rests on it: like Gmail's own tooltips, dark, at once and with no motion
 * (as in the structure in use, ui/panel/railTip.ts). The keys never bring
 * it up: the left arrow, which hands them to the panel, unfolds it.
 *
 * It stands in the page and not in the panel, which clips whatever is
 * wider than the rail, and it lies over our list and over Gmail's.
 */
import type { BundleInfo } from '../core/panel';

/** The attribute our element is known by on the page. */
export const TIP = 'data-tidings-tip';

const LOOK = [
  'position:fixed', 'z-index:2147483000', 'pointer-events:none', 'margin:0',
  'padding:4px 8px', 'border-radius:4px', 'background:#3c4043', 'color:#fff',
  'font:500 12px/16px "Google Sans Text","Google Sans",Roboto,system-ui,sans-serif',
  'letter-spacing:.1px', 'white-space:nowrap', 'max-width:280px', 'overflow:hidden', 'text-overflow:ellipsis',
  'box-shadow:0 1px 2px rgba(60,64,67,.3)', 'transform:translateY(-50%)',
].join(';');

/** What it says: the whole name, and how much is in the bundle. */
export function tipText(b: BundleInfo): string {
  const name = b.kind === 'inbox' ? 'Home' : b.parent ? `${b.parent}/${b.name}` : b.name;
  return b.kind === 'inbox' && !b.total ? name : `${name} · ${b.total}`;
}

export class RailTip {
  private tip: HTMLElement | null = null;
  /** The row it stands beside. Null: it is not on show. */
  private row: HTMLElement | null = null;

  constructor(private doc: Document) {}

  show(row: HTMLElement, b: BundleInfo): void {
    this.row = row;
    if (!this.tip) {
      this.tip = this.doc.createElement('div');
      this.tip.setAttribute(TIP, '');
      this.tip.setAttribute('role', 'tooltip');
      this.tip.style.cssText = LOOK;
    }
    const at = row.getBoundingClientRect();
    this.tip.textContent = tipText(b);
    this.tip.style.left = `${Math.round(at.right - 8)}px`;
    this.tip.style.top = `${Math.round(at.top + at.height / 2)}px`;
    if (!this.tip.isConnected) this.doc.body.append(this.tip);
  }

  /** It goes. `row`: only when it is that one it stands beside. */
  hide(row: HTMLElement | null = this.row): void {
    if (row !== this.row) return;
    this.row = null;
    this.tip?.remove();
  }
}
