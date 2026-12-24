/**
 * Where our own list stands on Gmail's page, and how Gmail's own column
 * gives way to it. Everything known about Gmail's markup for that is here.
 *
 * Gmail lays its page out as a row (measured live, 2026-12-24, with the
 * menu folded): its menu, then one column with everything else
 * (div.nH.bkK: lists, the reader, their toolbars), then its side panel.
 * - The row is as high as its tallest part. Gmail's script gives the menu
 *   the height the window leaves, and the white card in the column that
 *   height less 16px.
 * - The column has a 16px left margin by a rule that goes by what stands
 *   before it: with an element of ours before it, the margin is gone.
 * - In the split layout the card holds the toolbar across, and under it
 *   the list, a 5px divider and the pane. List and pane share the width
 *   by a ratio (inline flex-grow on each, 39.4 : 60.6 on the day), with
 *   least widths of 360px and 344px.
 *
 * Our list is an element of its own in that row, in front of the column,
 * with a divider and an empty pane after it for the split layout:
 * - They never make the row higher: their own content does not count for
 *   their size (contain: size), the row stretches them. Otherwise the row
 *   grew past the window and the whole page could be scrolled (seen live).
 * - The column gives way by its width going to nothing. Taken out with
 *   display:none it comes back with wrong heights; at no width Gmail goes
 *   on loading and drawing in it as ever.
 * - Beside our list the column takes the pane's share of the width, so an
 *   email in it stands where Gmail's split layout has it.
 *
 * What is on show is one word on the page's root element (STAGE), and the
 * style sheet below goes by it, so the whole page changes in one step:
 * - boot: nothing of ours is there yet. Gmail's column is kept out of
 *   sight so that its list never shows, and comes into sight by itself if
 *   our code never gets going.
 * - list: our list, across the whole width.
 * - list-split: our list at the split layout's share, an empty pane beside it.
 * - read: Gmail's column alone, with the email.
 * - read-split: our list at the split layout's share, Gmail's column beside it.
 * - native: Gmail's column alone, whatever it shows.
 */

/** The attribute on the page's root element that says what is on show. */
export const STAGE = 'data-tidings-stage';
export type Stage = 'boot' | 'list' | 'list-split' | 'read' | 'read-split' | 'native';

/** The ids of our own elements in Gmail's row. */
export const HOST_ID = 'tidings-list';
export const DIVIDE_ID = 'tidings-divide';
export const PANE_ID = 'tidings-pane';
const STYLE_ID = 'tidings-stage';

const COLUMN = 'div.nH.bkK';

/** Gmail's column: everything right of its menu. None while Gmail is not there yet. */
export const gmailColumn = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>(COLUMN);

const each = (stages: Stage[], rest: string): string => stages.map((s) => `html[${STAGE}="${s}"] ${rest}`).join(', ');

/** The style sheet that lays the page out by the stage. */
export const stageCss = (): string => `
@keyframes tidings-boot { to { visibility: visible; } }
html[${STAGE}="boot"] ${COLUMN} { visibility: hidden; animation: tidings-boot 0s linear 6s forwards; }
${each(['boot', 'native', 'read'], COLUMN)} { margin-left: 16px; }
${each(['list', 'list-split'], COLUMN)} { flex: 0 0 0px !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
html[${STAGE}="read-split"] ${COLUMN} { flex: var(--tidings-pane-grow, 60) 0 0px !important; min-width: 344px !important; margin-left: 0 !important; }
html[${STAGE}="read-split"] ${COLUMN} > div.nH { border-top-left-radius: 0 !important; border-bottom-left-radius: 0 !important; }
#${HOST_ID}, #${DIVIDE_ID}, #${PANE_ID} { display: none; box-sizing: border-box; min-width: 0; align-self: stretch; contain: size; margin: 0 0 16px 0; background: var(--tidings-card, #fff); overflow: hidden; }
${each(['list', 'list-split', 'read-split'], '#' + HOST_ID)} { display: flex; flex-direction: column; margin-left: 16px; }
html[${STAGE}="list"] #${HOST_ID} { flex: 1 1 auto; border-radius: 16px; }
${each(['list-split', 'read-split'], '#' + HOST_ID)} { flex: var(--tidings-list-grow, 40) 0 0px; min-width: 360px; border-radius: 16px 0 0 16px; }
${each(['list-split', 'read-split'], '#' + DIVIDE_ID)} { display: block; flex: 0 0 5px; border: solid var(--tidings-line, rgba(100, 121, 143, 0.12)); border-width: 0 1px; }
html[${STAGE}="list-split"] #${PANE_ID} { display: block; flex: var(--tidings-pane-grow, 60) 0 0px; min-width: 344px; border-radius: 0 16px 16px 0; }
#${HOST_ID} > .tidings-head { flex: 0 0 48px; }
`;

/** Our style sheet is on the page (once). */
export function installStage(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = stageCss();
  (doc.head ?? doc.documentElement).append(st);
}

export function setStage(doc: Document, stage: Stage | null): void {
  const root = doc.documentElement;
  if (stage === null) root.removeAttribute(STAGE);
  else if (root.getAttribute(STAGE) !== stage) root.setAttribute(STAGE, stage);
}

export const stageOf = (doc: Document): Stage | null => doc.documentElement.getAttribute(STAGE) as Stage | null;

/** Our elements in Gmail's row. */
export interface Places {
  /** Where our list goes. */
  host: HTMLElement;
  /** The line between the list and what stands beside it, in the split layout. */
  divide: HTMLElement;
  /** The empty pane of the split layout. */
  pane: HTMLElement;
}

const made = new WeakMap<Document, Places>();

/**
 * Our elements stand in Gmail's row, in front of its column: the list's
 * host, the divider, the empty pane. Made once and put back when Gmail
 * builds its row anew. None while Gmail's column is not there.
 */
export function mount(doc: Document): Places | null {
  let places = made.get(doc) ?? null;
  // Everything is where it was put: nothing to look for.
  if (places && places.host.nextElementSibling === places.divide && places.divide.nextElementSibling === places.pane && places.pane.nextElementSibling?.matches(COLUMN)) return places;
  const column = gmailColumn(doc);
  const row = column?.parentElement;
  if (!column || !row) return null;
  if (!places) {
    const el = (id: string): HTMLElement => {
      // (One left behind by an earlier run of this code, after the extension was reloaded under the tab, goes.)
      doc.getElementById(id)?.remove();
      const div = doc.createElement('div');
      div.id = id;
      return div;
    };
    places = { host: el(HOST_ID), divide: el(DIVIDE_ID), pane: el(PANE_ID) };
    const head = doc.createElement('div');
    head.className = 'tidings-head';
    places.host.append(head);
    made.set(doc, places);
  }
  for (const el of [places.host, places.divide, places.pane]) row.insertBefore(el, column);
  return places;
}

/** Our elements and our style sheet are taken off the page: Gmail as it is without us. */
export function unmount(doc: Document): void {
  const places = made.get(doc);
  for (const el of places ? [places.host, places.divide, places.pane] : []) el.remove();
  made.delete(doc);
  doc.getElementById(STYLE_ID)?.remove();
  setStage(doc, null);
}

/**
 * The colour of the card Gmail's lists stand on (it follows Gmail's theme),
 * for our own. None when it cannot be told.
 */
export function cardColor(view: HTMLElement): string | null {
  const win = view.ownerDocument.defaultView;
  if (!win) return null;
  for (let el: HTMLElement | null = view; el && !el.matches(COLUMN); el = el.parentElement) {
    const color = win.getComputedStyle(el).backgroundColor;
    if (color && color !== 'transparent' && !/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(color)) return color;
  }
  return null;
}

/**
 * How Gmail shares the width between the list and the pane of its split
 * layout: the two numbers it wrote on them (the list and the pane get the
 * room in that ratio). None when it wrote none, or it is not the split
 * layout.
 */
export function splitOf(view: HTMLElement): { list: number; pane: number } | null {
  const grow = (part: string): number => Number(view.querySelector<HTMLElement>(`.Nr.Nm > .Nu.${part}`)?.style.flexGrow || 0);
  const list = grow('tf');
  const pane = grow('S3');
  return list > 0 && pane > 0 ? { list, pane } : null;
}

/** The colour of the lines of the divider in Gmail's split layout (it follows Gmail's theme). None when it cannot be told. */
export function dividerColor(view: HTMLElement): string | null {
  const line = view.querySelector<HTMLElement>('.Nr.Nm > .Nt');
  const win = view.ownerDocument.defaultView;
  if (!line || !win) return null;
  const css = win.getComputedStyle(line);
  return css.borderLeftStyle === 'solid' && css.borderLeftColor ? css.borderLeftColor : null;
}
