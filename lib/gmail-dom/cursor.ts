/*
 * Gmail's own cursor (its blue bar, tr.btb) onto a row of the list. Its j / k
 * go one row at a time: 42 of them took ~0.9s live, the list held under its
 * copy meanwhile. Ticking a row and unticking it puts the cursor there at
 * once (live 2026-12-22, Q170: ~50ms, nothing left ticked, no email opened).
 */
import { sendPageKey } from '../probe/observe';

/** From how many rows away the tick is quicker than Gmail's j / k. */
const FAR = 4;

const cursorAt = (rows: HTMLElement[]) => rows.findIndex((r) => r.classList.contains('btb'));

export function pressBox(row: HTMLElement): boolean {
  const c = row.querySelector<HTMLElement>('[role="checkbox"]');
  if (!c) return false;
  for (const type of ['mousedown', 'mouseup', 'click']) c.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  return true;
}

export function cursorTo(rows: HTMLElement[], to: number) {
  const target = rows[to];
  if (!target) return;
  if (Math.abs(to - cursorAt(rows)) >= FAR) {
    const box = () => target.querySelector('[role="checkbox"]')?.getAttribute('aria-checked');
    const was = box();
    pressBox(target);
    if (box() !== was) pressBox(target);
    // Should the tick ever come late, it goes again all the same.
    else setTimeout(() => box() !== was && pressBox(target), 120);
    if (target.classList.contains('btb')) return;
  }
  const had = cursorAt(rows);
  if (had < 0) sendPageKey('j', 'KeyJ', 74, false, 'body'); // no cursor yet: j puts one on the first row
  const delta = to - Math.max(had, 0);
  for (let k = 0; k < Math.abs(delta); k++) {
    if (delta > 0) sendPageKey('j', 'KeyJ', 74, false, 'body');
    else sendPageKey('k', 'KeyK', 75, false, 'body');
  }
}
