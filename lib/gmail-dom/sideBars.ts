/** No sideways scrollbars for a moment, while an email opens in the right split. (No imports: reader.ts and splitGlide.ts both use it.) */

/*
 * The email starts 16px to the right of its place: a box around it that can
 * scroll got a sideways scrollbar for as long as it slid. That took 15px of
 * the list's height, and a list scrolled to its end moved by them once the
 * scrollbar went (live 2026-12-23, 1.0.426).
 */
export function noSideScroll(els: HTMLElement[]): (() => void)[] {
  const boxes = new Set<HTMLElement>();
  for (const el of els) for (let n: HTMLElement | null = el; n && n !== document.body && !boxes.has(n); n = n.parentElement) boxes.add(n);
  const open = [...boxes].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowX));
  return open.map((n) => {
    const was = n.style.getPropertyValue('overflow-x');
    const prio = n.style.getPropertyPriority('overflow-x');
    n.style.setProperty('overflow-x', 'hidden', 'important');
    return () => (was ? n.style.setProperty('overflow-x', was, prio) : n.style.removeProperty('overflow-x'));
  });
}

/*
 * The same from the key or click that opens it: Gmail lays its toolbar out for the
 * email's place first, too wide with our panel still there, and a grey bar stood under
 * the list until the pane showed (0.1-0.15s, live 2026-12-23, 11 of 11, Q315).
 */
let opening: (() => void)[] = [];
let openingTimer = 0;
export function noSideScrollOpening(list: HTMLElement | null | undefined) {
  if (!list) return;
  openingOver();
  opening = noSideScroll([list]);
  openingTimer = window.setTimeout(openingOver, 3000);
}
export function openingOver() {
  clearTimeout(openingTimer);
  for (const back of opening) back();
  opening = [];
}
