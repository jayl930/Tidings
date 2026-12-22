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

/** The tick is on its way out (see `apart`). */
export let cursorJumping = false;

/**
 * `apart`: the untick goes in the next frame. Each of the two makes Gmail
 * style the whole page twice: with a long list the page stood still for
 * 0.5-0.7s (live 2026-12-22, Q218). Only under a copy, where the tick is not seen.
 */
export function cursorTo(rows: HTMLElement[], to: number, apart = false) {
  const target = rows[to];
  if (!target) return;
  /*
   * All the rows Gmail has, those on their way out too: its cursor can be on
   * one (`rows` has them left out), and j / k step on them. Taken for no
   * cursor at all, it went down by as many rows as the row's place in the
   * list (l on the copy after z, then ↓ ↓: 3 rows too far, QA 2026-12-22, Q225).
   */
  rows = [...(target.parentElement?.children ?? [])].filter((r): r is HTMLElement => r instanceof HTMLElement && r.matches('tr.zA'));
  to = rows.indexOf(target);
  if (Math.abs(to - cursorAt(rows)) >= FAR) {
    const box = () => target.querySelector('[role="checkbox"]')?.getAttribute('aria-checked');
    const was = box();
    pressBox(target);
    if (box() !== was && apart) {
      cursorJumping = true;
      requestAnimationFrame(() =>
        setTimeout(() => {
          cursorJumping = false;
          if (box() !== was) pressBox(target);
        }),
      );
    } else if (box() !== was) pressBox(target);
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
