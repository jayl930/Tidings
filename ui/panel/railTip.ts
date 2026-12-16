/**
 * The name of a bundle on the rail, shown beside its dot while the pointer
 * rests on it, like Gmail's own tooltips. It sits in the page, not in the
 * panel: the panel's slot clips anything wider than the 64px rail, and the
 * tooltip has to lie over Gmail's list.
 */
let tip: HTMLDivElement | null = null;

export function showRailTip(row: HTMLElement, name: string, count: string) {
  if (!tip) {
    tip = document.createElement('div');
    tip.setAttribute('data-gb-rail-tip', '');
    tip.setAttribute('role', 'tooltip');
    tip.style.cssText = [
      'position:fixed', 'z-index:2147483000', 'pointer-events:none', 'margin:0',
      'padding:4px 8px', 'border-radius:4px', 'background:#3c4043', 'color:#fff',
      'font:500 12px/16px "Google Sans Text","Google Sans",Roboto,system-ui,sans-serif',
      'letter-spacing:.1px', 'white-space:nowrap', 'max-width:280px', 'overflow:hidden', 'text-overflow:ellipsis',
      'box-shadow:0 1px 2px rgba(60,64,67,.3)', 'transform:translateY(-50%)',
    ].join(';');
  }
  const r = row.getBoundingClientRect();
  tip.textContent = count ? `${name} · ${count}` : name;
  tip.style.left = `${Math.round(r.right - 8)}px`;
  tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
  if (!tip.isConnected) document.body.append(tip);
}

export function hideRailTip() {
  tip?.remove();
}
