// What the frames say of a menu of Gmail's that a press of the user's brings (e2e/v2-menus.mjs, e2e/v2-further.mjs):
// where it is seen, whether it has the keys, and how soon it comes.
// Every frame is written down, with a menu or without one, and "soon" is told in frames: so many were drawn after the press
// and had no menu in them. By the clock it was the machine that was measured: a busy one draws nothing for 200ms at a time,
// with the menu standing in the page (v2-menus was red for that on GitHub, 2 runs of 5). A menu of ours that comes late has
// as many frames without it as ever.
import { until } from './v2.mjs';

/** In every page from its very start, before anything of ours is there: a key of our list's is heard by nobody after us. */
const early = () => {
  /** The menu of Gmail's that is seen. */
  window.__menuUp = () =>
    [...document.querySelectorAll('body > div.J-M[role="menu"]')].find((m) => {
      const css = getComputedStyle(m);
      return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' && m.offsetWidth > 0;
    });
  // (The user's own press, and not one of ours on something of Gmail's. A right click is no `click`.)
  for (const type of ['keydown', 'mousedown']) window.addEventListener(type, (e) => void (e.isTrusted && window.__seen && (window.__seen.pressed ??= performance.now())), true);
};

/** To be called before the page is opened. */
export async function menuFrames(page) {
  await page.addInitScript(early);
  /** A menu is seen, or none is. */
  const isUp = (on, ms) => until(page, (on) => !!window.__menuUp() === on, on, ms);
  /** From now on every frame is written down: where the menu is in it (null: there is none), whether that has the keys, and whether a list of Gmail's is in sight. */
  const watch = () =>
    page.evaluate(() => {
      if (window.__seen) window.__seen.on = false;
      const seen = (window.__seen = { frames: [], pressed: null, on: true });
      const look = () => {
        if (!seen.on) return;
        const menu = window.__menuUp();
        const r = menu?.getBoundingClientRect();
        const has = document.activeElement;
        seen.frames.push({
          at: seen.pressed === null ? null : performance.now() - seen.pressed,
          place: r ? `${Math.round(r.left)},${Math.round(r.top)}` : null,
          // (More's takes no focus, and has its keys where Gmail's button for it has that.)
          keys: !!menu && (menu.contains(has) || (menu.matches('.fake-more') && !!has.closest('.G-atb .nf:not([data-tidings-bar])'))),
          theirs: document.querySelector('div.nH.bkK').getBoundingClientRect().width > 0,
        });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  /** So many frames were drawn since the menu was seen first, that one among them. */
  const drawn = (n) => until(page, (n) => { const { frames } = window.__seen; const i = frames.findIndex((f) => f.place); return i >= 0 && frames.length - i >= n; }, n);
  /**
   * What the frames said. `places`: every place the menu was seen at ("gone": it was not there any more in a later one).
   * `keys`: it had them in every frame it was in. `without`: the frames after the press that had no menu yet.
   * `first`: when it was seen, ms after the press, to be read and not to be held against anything. `theirs`: the frames
   * with a list of Gmail's in sight.
   */
  const watched = () =>
    page.evaluate(() => {
      window.__seen.on = false;
      const { frames } = window.__seen;
      const i = frames.findIndex((f) => f.place);
      const from = i < 0 ? [] : frames.slice(i);
      return {
        places: [...new Set(from.map((f) => f.place ?? 'gone'))],
        keys: from.length > 0 && from.every((f) => f.keys || !f.place),
        without: (i < 0 ? frames : frames.slice(0, i)).filter((f) => f.at !== null).length,
        first: Math.round(from[0]?.at ?? -1),
        theirs: frames.filter((f) => f.theirs).length,
      };
    });
  return { isUp, watch, drawn, watched };
}
