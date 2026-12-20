/*
 * A row we tick only because Gmail needs a ticked row to act on (e in Home,
 * the label picker's hidden menu) never looks ticked: the checkbox stays
 * empty, the row keeps its plain (cursor) colour, and Gmail's toolbar keeps
 * the look it had (Gmail swaps it to its bulk actions while a row is ticked,
 * QA C4 2026-12-17). The user sees what they did, not Gmail's mechanics.
 */
import { coverToolbar } from './snapshot';

const KEEP = 'data-gb-keep';
const STYLE_ID = 'gmail-bundles-keep-style';

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const R = `div[role="main"] tr.zA.x7[${KEEP}]`;
  // Look as if not ticked: the plain cursor colours of each row style, and
  // the empty checkbox (Gmail swaps the checkbox's image when it ticks).
  st.textContent = `
div[role="main"] tr.zA[${KEEP}] [role="checkbox"] { background-image: var(--gb-plain-box) !important; }
body.gb-in-bundle ${R} { background: transparent !important; }
body.gb-in-bundle ${R}.btb { background: #eef2f7 !important; }
body.gb-in-bundle.gb-panel-focus ${R}.btb:not(:hover) { background: transparent !important; }
${R}.gbh-row::after { background: transparent !important; }
${R}.gbh-row.btb::after { background: #e3e9f2 !important; }
body.gb-panel-focus ${R}.gbh-row.btb:not(:hover)::after { background: transparent !important; }
${R}.gbh-row:hover::after { background: #e9eef6 !important; }`;
  document.head.append(st);
}

/**
 * A row Gmail ticked by itself (it puts a row back from Undo ticked, live
 * 2026-12-20, Q92) looks unticked, its checkbox drawn as `plainFrom`'s.
 * Returns the remover.
 */
export function lookUnticked(row: HTMLElement, plainFrom: Element | null | undefined): () => void {
  installStyle();
  const plain = plainFrom ? getComputedStyle(plainFrom).backgroundImage : '';
  if (plain && plain !== 'none') row.style.setProperty('--gb-plain-box', plain);
  row.setAttribute(KEEP, '');
  return () => {
    row.removeAttribute(KEEP);
    row.style.removeProperty('--gb-plain-box');
  };
}

/** Gmail re-renders the checkbox when it ticks: always look it up again. */
export const isTicked = (row: Element) =>
  row.classList.contains('x7') || row.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true';

/**
 * Call just BEFORE ticking `row`. Returns the release: call it once you have
 * unticked the row (or Gmail took it away); our look goes once Gmail's
 * unticked look is painted, or after `giveUp` ms at the latest.
 */
export function quietTick(row: HTMLElement, giveUp = 3000): () => void {
  installStyle();
  const plain = getComputedStyle(row.querySelector('[role="checkbox"]') ?? row).backgroundImage;
  if (plain && plain !== 'none') row.style.setProperty('--gb-plain-box', plain);
  row.setAttribute(KEEP, '');
  const uncover = coverToolbar();
  // Gmail rewrites the row's className when it ticks it, which drops Home's
  // own classes (card, heading) until Home puts them back: keep them on,
  // before the next paint, so the card never blinks.
  const ours = [...row.classList].filter((c) => c.startsWith('gbh-'));
  const keepClasses = new MutationObserver(() => {
    for (const c of ours) if (!row.classList.contains(c)) row.classList.add(c);
  });
  keepClasses.observe(row, { attributes: true, attributeFilter: ['class'] });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const t0 = performance.now();
    const done = () => {
      if (isTicked(row) && row.isConnected && performance.now() - t0 < giveUp) {
        setTimeout(done, 30);
        return;
      }
      // Two frames, so Gmail's unticked look is painted before ours goes.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          // Gmail rewrites the row once more ~0.8s after e (verified live).
          setTimeout(() => keepClasses.disconnect(), 1500);
          row.removeAttribute(KEEP);
          row.style.removeProperty('--gb-plain-box');
          uncover();
        }),
      );
    };
    done();
  };
}
