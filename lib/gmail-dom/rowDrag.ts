import { SKIN } from './skin';
/*
 * A row dragged in Gmail's list shows Gmail's "Label 1 conversation" ghost
 * (div.lE on body, cursor "grabbing"), for dropping on a label in Gmail's
 * left list. Our panel stands in that list's place and takes no drops, so
 * the drag led nowhere (live 2026-12-21). Jay's pick C, 12-21: no drag at all.
 *
 * Gmail starts its drag from its own mouse listeners, which run before any
 * of ours can stop them (blocking mousemove and pointermove did not stop it,
 * live). So while a row is pressed the ghost is not drawn and the page keeps
 * its own cursor: the pointer stays the row's, and a drop meets the element
 * under it, where Gmail does nothing with it.
 */
const PRESS = 'gb-row-press';
const STYLE_ID = 'gmail-bundles-row-drag';

export function installNoRowDrag() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
body.${SKIN}.${PRESS} > .lE { display: none !important; }
body.${SKIN}.${PRESS} { cursor: auto !important; }
`;
  document.head.append(st);
  const off = () => document.body.classList.remove(PRESS);
  // Gmail keeps its ghost on the page ~0.3s after the mouse is let go (it
  // slides it back, live 2026-12-21): stay hidden until it is gone (2s cap).
  let waitGhost = 0;
  const offWhenGhostGone = () => {
    clearTimeout(waitGhost);
    const until = performance.now() + 2000;
    const check = () => {
      if (document.querySelector('body > .lE') && performance.now() < until) waitGhost = window.setTimeout(check, 50);
      else off();
    };
    waitGhost = window.setTimeout(check, 0);
  };
  addEventListener(
    'mousedown',
    (e) => {
      if (e.button !== 0 || !document.body.classList.contains(SKIN)) return;
      const t = e.target as Element | null;
      if (t?.closest?.('div[role="main"] tr.zA')) {
        clearTimeout(waitGhost);
        document.body.classList.add(PRESS);
      }
    },
    true,
  );
  addEventListener('mouseup', offWhenGhostGone, true);
  addEventListener('blur', offWhenGhostGone);
}
