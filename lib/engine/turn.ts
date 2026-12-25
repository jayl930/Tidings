/**
 * How the page moves when the user switches bundles on or off with the tab
 * open: as in the structure in use (entrypoints/gmail.content, splitGlide),
 * to the pixel and the millisecond.
 *
 * On: the page is laid out in one step, with the panel at its full width.
 * What stands right of it (our list, or Gmail's column) is held where Gmail
 * had it, under the panel, until that has been painted. Then it glides out
 * from under it. Only a transform moves, which the browser runs beside
 * whatever the page is busy with: a panel that grew to its width had
 * everything beside it laid out anew in every frame, stood still for 100ms
 * and then jumped.
 *
 * Off: the panel folds away and fades, and what stands beside it takes its
 * room. It folds to as wide as the margin is that Gmail leaves at the left of
 * its column: when the panel is gone that margin is there again, and nothing
 * moves by it.
 */
import { gmailColumn, HOST_ID, PANEL_ID } from './column';
import type { Env } from './env';
import { resized } from './press';
import { maySlide } from './slides';

/** How long the panel folds, and how long it takes until all of that is over, ms. */
export const FOLD_MS = 160;
export const FOLDED_MS = FOLD_MS + 20;
/** How long what is beside the panel glides out from under it, ms. */
export const COME_MS = 200;
/** Gmail measures its page again this long after it got another width by our doing, ms: it goes by the window's size alone, and only when it hears that this changed. */
export const MEASURE_MS = 220;
/** The margin Gmail leaves at the left of its column, px. */
const MARGIN = 16;
const CURVE = 'cubic-bezier(.2,0,0,1)';

/** The attribute on the page's root element that is there while our screen is on its way out. */
export const FOLDING = 'data-tidings-folding';
const STYLE_ID = 'tidings-turn';

export const turnCss = (): string => `
html[${FOLDING}] #${PANEL_ID}, html[${FOLDING}] #${HOST_ID} { pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
html[${FOLDING}] #${PANEL_ID} { flex: 0 0 ${MARGIN}px !important; width: ${MARGIN}px !important; opacity: 0; transition: flex-basis ${FOLD_MS}ms ${CURVE}, width ${FOLD_MS}ms ${CURVE}, opacity 120ms linear !important; }
}
`;

/** Our screen begins to go: the panel folds away, and nothing of ours takes the mouse any more. */
export function foldAway(doc: Document): void {
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = turnCss();
    (doc.head ?? doc.documentElement).append(st);
  }
  doc.documentElement.setAttribute(FOLDING, '');
}

/** Nothing of that is left on the page. */
export function unfold(doc: Document): void {
  doc.getElementById(STYLE_ID)?.remove();
  doc.documentElement.removeAttribute(FOLDING);
}

/** Where Gmail's column starts, px from the left of the window. Null: it is not there. */
export const columnLeft = (doc: Document): number | null => gmailColumn(doc)?.getBoundingClientRect().left ?? null;

/**
 * The panel has just come on show, in this very step, and what stands right
 * of it comes out from under it, from `left`, where Gmail's column started.
 * Returns the call that ends it wherever it is.
 */
export function comeOut(env: Env, left: number): () => void {
  const { doc } = env;
  const panel = doc.getElementById(PANEL_ID);
  const by = panel ? Math.round(panel.getBoundingClientRect().right - left) : 0;
  if (!panel || by <= 0 || !maySlide(doc)) return () => {};
  const column = gmailColumn(doc);
  const beside: HTMLElement[] = [];
  for (let el = panel.nextElementSibling as HTMLElement | null; el; el = el === column ? null : (el.nextElementSibling as HTMLElement | null)) beside.push(el);
  const from = `translateX(${-by}px)`;
  let runs: Animation[] = [];
  const free = (): void => beside.forEach((el) => el.style.removeProperty('transform'));
  const end = (): void => {
    wait();
    free();
    for (const run of runs) run.cancel();
    runs = [];
    panel.style.removeProperty('z-index');
  };
  panel.style.zIndex = '1';
  for (const el of beside) el.style.transform = from;
  // (Two frames: the page as it stands now is laid out and painted first.)
  let wait = env.frame(() => {
    wait = env.frame(() => {
      free();
      runs = beside.map((el) => el.animate([{ transform: from }, { transform: 'none' }], { duration: COME_MS, easing: CURVE, fill: 'backwards' }));
      wait = env.after(COME_MS + 60, end);
    });
  });
  return end;
}

/** Gmail's column has another width than before: Gmail measures its page, now and once more when everything stands. Returns the call that takes the second one back. */
export function measured(env: Env): () => void {
  resized(env.doc);
  return env.after(MEASURE_MS, () => resized(env.doc));
}
