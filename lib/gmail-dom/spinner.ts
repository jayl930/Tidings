/**
 * The refresh spinner: Google's indeterminate circular progress (an arc that
 * grows and shrinks while the whole turns) in the place of Gmail's refresh
 * icon while Refresh reads the inbox.
 *
 * It was an animated SVG image in the icon's background. Those animate on
 * the page's main thread, and Refresh is exactly when Gmail keeps that thread
 * busy (it loads the inbox and goes back), so the spinner stuttered; and every
 * time Gmail's toolbar and our copy of it swapped, the image started over
 * (QA 2026-12-13). This one is one element of our own, over the icon, moved
 * only by CSS transforms, which the browser runs off the main thread: the
 * arc is two half-circles turning in clipped halves (the way Google's own
 * Material spinners are built).
 */
const ID = 'gb-spin';
const STYLE_ID = 'gmail-bundles-spin-style';
const ARC = 1333;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const ease = 'cubic-bezier(.4,0,.2,1)';
  st.textContent = `
#${ID} { position: fixed; z-index: 6; width: 18px; height: 18px; pointer-events: none; color: #0b57d0; animation: gb-spin-turn 1568ms linear infinite; }
body.gb-dark #${ID} { color: #a8c7fa; }
#${ID} > i { position: absolute; inset: 0; animation: gb-spin-fill ${ARC * 4}ms ${ease} infinite both; }
#${ID} b { position: relative; display: inline-block; width: 50%; height: 100%; overflow: hidden; }
#${ID} b > u, #${ID} s > u { position: absolute; top: 0; bottom: 0; width: 200%; box-sizing: border-box; border: 2px solid currentColor; border-bottom-color: transparent; border-radius: 50%; }
#${ID} b:first-child > u { left: 0; border-right-color: transparent; transform: rotate(129deg); animation: gb-spin-l ${ARC}ms ${ease} infinite both; }
#${ID} b:last-child > u { left: -100%; border-left-color: transparent; transform: rotate(-129deg); animation: gb-spin-r ${ARC}ms ${ease} infinite both; }
#${ID} s { position: absolute; top: 0; left: 45%; width: 10%; height: 100%; overflow: hidden; }
#${ID} s > u { width: 1000%; left: -450%; }
@keyframes gb-spin-turn { to { transform: rotate(360deg); } }
@keyframes gb-spin-fill { 12.5% { transform: rotate(135deg); } 25% { transform: rotate(270deg); } 37.5% { transform: rotate(405deg); } 50% { transform: rotate(540deg); } 62.5% { transform: rotate(675deg); } 75% { transform: rotate(810deg); } 87.5% { transform: rotate(945deg); } to { transform: rotate(1080deg); } }
@keyframes gb-spin-l { from { transform: rotate(130deg); } 50% { transform: rotate(-5deg); } to { transform: rotate(130deg); } }
@keyframes gb-spin-r { from { transform: rotate(-130deg); } 50% { transform: rotate(5deg); } to { transform: rotate(-130deg); } }
@media (prefers-reduced-motion: reduce) { #${ID}, #${ID} > i, #${ID} u { animation-duration: 4.2s !important; } }`;
  document.head.append(st);
}

/** Gmail's refresh icon on screen: our toolbar copy's while the list is frozen, else Gmail's. */
function icon(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>('div[act="20"] .asf')];
  return all.find((e) => e.closest('#gb-snap-tb') && e.getBoundingClientRect().width > 0) ?? all.find((e) => e.offsetParent !== null) ?? null;
}

let el: HTMLElement | null = null;
let raf = 0;

/** Show the spinner over Gmail's refresh icon (and keep it there), or take it away. */
export function refreshSpinner(on: boolean) {
  if (!on) {
    cancelAnimationFrame(raf);
    raf = 0;
    el?.remove();
    el = null;
    return;
  }
  if (el) return;
  installStyle();
  el = document.createElement('div');
  el.id = ID;
  el.setAttribute('aria-hidden', 'true');
  // Two clipped halves and the sliver between them, each with a circle that turns.
  el.innerHTML = '<i><b><u></u></b><s><u></u></s><b><u></u></b></i>';
  document.body.append(el);
  let last = '';
  const follow = () => {
    if (!el) return;
    const r = icon()?.getBoundingClientRect();
    // Hidden while no icon shows (an email open over the list, say).
    const at = r && r.width ? `${Math.round(r.left + r.width / 2 - 9)},${Math.round(r.top + r.height / 2 - 9)}` : '';
    if (at !== last) {
      last = at;
      const [x, y] = at.split(',');
      Object.assign(el.style, at ? { display: '', left: `${x}px`, top: `${y}px` } : { display: 'none' });
    }
    raf = requestAnimationFrame(follow);
  };
  follow();
}
