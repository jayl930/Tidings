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

/**
 * Gmail's cursor one row down (1) or up (-1) in the list as the user sees it.
 * An archived row is hidden at once, but Gmail keeps it in its list 1.6-3s
 * more with an email open, at times until the list is loaded again, and its
 * j / k stop there: ↑ opened the email archived a moment ago (live
 * 2026-12-22, Q227). One key more for each such row in between.
 */
export function stepCursor(dir: 1 | -1, target: 'active' | 'body' = 'body') {
  // By the leaving rows' own list, never by what is in view: that lays the page out once more (Q200).
  const list = document.querySelector('div[role="main"]:not(#gb-snap) tr.zA[data-gb-out]')?.parentElement;
  const at = list && [...list.children].find((r) => r.matches('tr.zA.btb'));
  let n = 1;
  const next = (r: Element | null | undefined) => (dir > 0 ? r?.nextElementSibling : r?.previousElementSibling);
  let r = next(at);
  // (A row on its way out whose e Gmail still has to get is where the cursor goes: rowOut.ts, AHEAD.)
  while (r?.matches('tr.zA[data-gb-out]:not([data-gb-out="next"])')) {
    n++;
    r = next(r);
  }
  // Nothing but leaving rows that way: one key, as ever.
  if (!r?.matches('tr.zA')) n = 1;
  for (; n > 0; n--) sendPageKey(dir > 0 ? 'j' : 'k', dir > 0 ? 'KeyJ' : 'KeyK', dir > 0 ? 74 : 75, false, target);
}

/**
 * Gmail moves its cursor on by itself (e on the open email, its own j / k):
 * onto a row already archived, it goes on from there before that email is in
 * the pane (e, ↑, e: the first email opened again, 2026-12-22, Q228).
 * `from` is the row it is on now.
 */
let stepping: { stop: () => void } | null = null;
export function stepOffLeaving(from: HTMLElement | null, dir: 1 | -1) {
  stepping?.stop();
  const list = from?.parentElement;
  if (!list || ![...list.children].some((r) => r !== from && r.matches('tr.zA[data-gb-out]'))) return;
  const land = () => {
    const at = [...list.children].find((r) => r !== from && r.matches('tr.zA.btb'));
    if (!at) return;
    stop();
    if (!at.hasAttribute('data-gb-out')) return;
    const rows = [...list.children].filter((r) => r === at || (r.matches('tr.zA') && !r.hasAttribute('data-gb-out')));
    const i = rows.indexOf(at);
    if (rows[i + dir]) stepCursor(dir);
    else if (rows[i - dir]) stepCursor(dir > 0 ? -1 : 1);
  };
  const mo = new MutationObserver(land);
  const timer = setTimeout(() => stop(), 2500);
  const stop = () => {
    clearTimeout(timer);
    mo.disconnect();
    if (stepping === me) stepping = null;
  };
  const me = (stepping = { stop });
  mo.observe(list, { subtree: true, attributes: true, attributeFilter: ['class'] });
  land(); // there already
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
