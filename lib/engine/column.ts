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
 * with a divider and an empty pane after it for the split layout, and the
 * panel of bundles before it. The divider is the one of the structure in
 * use: 3px wide, a 1px line in its middle (Gmail's own 5px one with its
 * two lines taken off, measured live 2026-12-24). So our list and what
 * stands beside it share 2px more than Gmail's own split list and pane do.
 * About all of them:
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
 * - read-split: our list at the split layout's share, Gmail's column beside it
 *   (how the email is laid out in it then: reader.ts).
 * - native: Gmail's column alone, whatever it shows. An empty inbox is
 *   Gmail's own list like that, with nothing of ours in front of it. So
 *   Gmail's card stands empty for as long as what is in it was opened by us
 *   (BEHIND, away.ts) and not by the user.
 *
 * The panel of bundles has a word of its own on the root element (PANEL):
 * wide, or folded to its rail. It stands at the left of whatever the stage
 * has on show, with the card's colour faintly tinted and the card's
 * rounding on its left side (as the panel of the structure in use,
 * measured live 2026-12-24: 264px wide, the rail 64px). With it there,
 * nothing after it has a left margin: our list and Gmail's column start
 * where the panel ends. Folded or given another width by the user, it glides
 * there (GLIDE: the time and the curve of the structure in use). Folded by an
 * email it has its width at once, and what stands beside it is shown gliding
 * over (glide.ts).
 *
 * Our list's element holds, from the top: the place of the header of the
 * bundle on screen, a band as high as Gmail's toolbar is in the structure
 * in use (38px: the rows start where they start there), and the rows.
 */

import { mainView, refreshButton } from './dom';

/** The attribute on the page's root element that says what is on show. */
export const STAGE = 'data-tidings-stage';
export type Stage = 'boot' | 'list' | 'list-split' | 'read' | 'read-split' | 'native';

/** The attribute on the page's root element that is there while what Gmail has on show is ours and not the user's: it was sent there behind our list (away.ts). */
export const BEHIND = 'data-tidings-behind';

/** The attribute on the page's root element that says Gmail is in a dark theme ("dark"). Absent: a light one. */
export const THEME = 'data-tidings-theme';

/** The attribute on the page's root element that says how the panel of bundles stands. Absent: no panel. */
export const PANEL = 'data-tidings-panel';
export type PanelMode = 'wide' | 'rail';
/** The width of the panel folded to its rail, px. */
export const RAIL_W = 64;
/** The width of the panel when nobody set one, px. */
export const PANEL_W = 264;

/** The height of the band between the header of our list and its rows, px. */
export const BAND_H = 38;

/** The attribute on the page's root element that is there when the panel glides to the width it was last given. */
export const GLIDE = 'data-tidings-glide';
/** How long it glides, ms. */
export const GLIDE_MS = 160;

/** The ids of our own elements in Gmail's row. */
export const PANEL_ID = 'tidings-panel';
export const HOST_ID = 'tidings-list';
export const DIVIDE_ID = 'tidings-divide';
export const PANE_ID = 'tidings-pane';
const STYLE_ID = 'tidings-stage';

const COLUMN = 'div.nH.bkK';

/** Gmail's column: everything right of its menu. None while Gmail is not there yet. */
export const gmailColumn = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>(COLUMN);

const each = (stages: Stage[], rest: string): string => stages.map((s) => `html[${STAGE}="${s}"] ${rest}`).join(', ');

/** The style sheet that lays the page out by the stage, and by how the panel stands. */
export const stageCss = (): string => `
@keyframes tidings-boot { to { visibility: visible; } }
html[${STAGE}="boot"] ${COLUMN} { visibility: hidden; animation: tidings-boot 0s linear 6s forwards; }
${each(['boot', 'native', 'read'], COLUMN).replace(/html\[/g, `html:not([${PANEL}])[`)} { margin-left: 16px; }
${each(['list', 'list-split'], COLUMN)} { flex: 0 0 0px !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
html[${BEHIND}][${STAGE}="native"] ${COLUMN} > div.nH > * { visibility: hidden !important; }
html[${STAGE}="read-split"] ${COLUMN} { flex: var(--tidings-pane-grow, 60) 0 0px !important; min-width: 344px !important; margin-left: 0 !important; }
html[${STAGE}="read-split"] ${COLUMN} > div.nH { border-top-left-radius: 0 !important; border-bottom-left-radius: 0 !important; }
#${PANEL_ID}, #${HOST_ID}, #${DIVIDE_ID}, #${PANE_ID} { display: none; box-sizing: border-box; min-width: 0; align-self: stretch; contain: size; margin: 0 0 16px 0; overflow: hidden; }
#${HOST_ID}, #${DIVIDE_ID}, #${PANE_ID} { background: var(--tidings-card, #fff); }
#${PANEL_ID} { position: relative; border-radius: 16px 0 0 16px; background: color-mix(in srgb, var(--tidings-card, #fff) 96%, #6f8fbf); }
html[${PANEL}] #${PANEL_ID} { display: block; }
html[${PANEL}="wide"] #${PANEL_ID} { flex: 0 0 var(--tidings-panel-w, ${PANEL_W}px); width: var(--tidings-panel-w, ${PANEL_W}px); }
html[${PANEL}="rail"] #${PANEL_ID} { flex: 0 0 ${RAIL_W}px; width: ${RAIL_W}px; }
html[${GLIDE}] #${PANEL_ID} { transition: flex-basis ${GLIDE_MS}ms cubic-bezier(.2,0,0,1), width ${GLIDE_MS}ms cubic-bezier(.2,0,0,1); }
${each(['list', 'list-split', 'read-split'], '#' + HOST_ID)} { display: flex; flex-direction: column; }
html:not([${PANEL}]) #${HOST_ID} { margin-left: 16px; }
html[${STAGE}="list"] #${HOST_ID} { flex: 1 1 auto; border-radius: 16px; }
${each(['list-split', 'read-split'], '#' + HOST_ID)} { flex: var(--tidings-list-grow, 40) 0 0px; min-width: 360px; border-radius: 16px 0 0 16px; }
#${DIVIDE_ID} { --tidings-divide: #e3e6ea; }
html[${THEME}="dark"] #${DIVIDE_ID} { --tidings-divide: #ffffff1f; }
${each(['list-split', 'read-split'], '#' + DIVIDE_ID)} { display: block; flex: 0 0 3px; background: linear-gradient(var(--tidings-divide), var(--tidings-divide)) center / 1px 100% no-repeat var(--tidings-card, #fff); }
html[${STAGE}="list-split"] #${PANE_ID} { display: block; flex: var(--tidings-pane-grow, 60) 0 0px; min-width: 344px; border-radius: 0 16px 16px 0; }
#${HOST_ID} > .tidings-head { display: block; flex: 0 0 auto; min-height: 60px; }
#${HOST_ID} > .tidings-band { position: relative; flex: 0 0 ${BAND_H}px; }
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

/** How the panel of bundles stands: wide, folded to its rail, or not there (null). */
export function setPanel(doc: Document, mode: PanelMode | null): void {
  const root = doc.documentElement;
  if (mode === null) root.removeAttribute(PANEL);
  else if (root.getAttribute(PANEL) !== mode) root.setAttribute(PANEL, mode);
}

/** The panel glides to the width it is given next, or takes it in one step. Said before the width, in the same step. */
export const setGlide = (doc: Document, on: boolean): void => void doc.documentElement.toggleAttribute(GLIDE, on);

export const panelOf = (doc: Document): PanelMode | null => doc.documentElement.getAttribute(PANEL) as PanelMode | null;

/** What Gmail has on show is ours, or it is the user's (again). */
export const setBehind = (doc: Document, on: boolean): void => void doc.documentElement.toggleAttribute(BEHIND, on);

/** Gmail is in a dark theme, or in a light one: what we draw on its page takes its colours for it. */
export function setDark(doc: Document, dark: boolean): void {
  const root = doc.documentElement;
  if (!dark) root.removeAttribute(THEME);
  else if (root.getAttribute(THEME) !== 'dark') root.setAttribute(THEME, 'dark');
}

/** Our elements in Gmail's row. */
export interface Places {
  /** Where the panel of bundles goes. */
  panel: HTMLElement;
  /** Where our list goes: the header's place and the band, with the rows put in after them. */
  host: HTMLElement;
  /** In the host, above the rows: where the header of the bundle on screen goes. */
  head: HTMLElement;
  /** In the host, between the header and the rows: the place of Gmail's toolbar. */
  band: HTMLElement;
  /** The line between the list and what stands beside it, in the split layout. */
  divide: HTMLElement;
  /** The empty pane of the split layout. */
  pane: HTMLElement;
}

const made = new WeakMap<Document, Places>();

/** Our elements as they stand in Gmail's row, first to last. */
const inRow = (p: Places): HTMLElement[] => [p.panel, p.host, p.divide, p.pane];

/**
 * Our elements stand in Gmail's row, in front of its column: the panel,
 * the list's host, the divider, the empty pane. Made once and put back
 * when Gmail builds its row anew. None while Gmail's column is not there.
 */
export function mount(doc: Document): Places | null {
  let places = made.get(doc) ?? null;
  // Everything is where it was put: nothing to look for.
  if (places) {
    const row = inRow(places);
    if (row.every((el, i) => (i + 1 < row.length ? el.nextElementSibling === row[i + 1] : !!el.nextElementSibling?.matches(COLUMN)))) return places;
  }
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
    const part = (name: string): HTMLElement => {
      const div = doc.createElement('div');
      div.className = name;
      return div;
    };
    places = { panel: el(PANEL_ID), host: el(HOST_ID), head: part('tidings-head'), band: part('tidings-band'), divide: el(DIVIDE_ID), pane: el(PANE_ID) };
    places.host.append(places.head, places.band);
    made.set(doc, places);
  }
  for (const el of inRow(places)) row.insertBefore(el, column);
  return places;
}

/** Everything that stands right of the panel in Gmail's row, on show or not: our list, the divider, the empty pane, Gmail's column. None while ours are not there. */
export function besidePanel(doc: Document): HTMLElement[] {
  const places = made.get(doc);
  const column = gmailColumn(doc);
  return places && column ? [...inRow(places).slice(1), column] : [];
}

/** How far right of its place all of that shows at this moment, px, while it glides there (glide.ts). */
function asideOf(doc: Document): number {
  const column = gmailColumn(doc);
  const at = column && /^matrix\((.*)\)$/.exec(doc.defaultView?.getComputedStyle(column).transform ?? '');
  return at ? parseFloat(at[1]!.split(',')[4]!) || 0 : 0;
}

/**
 * Our elements are out of Gmail's row, as they are, until `mount` puts them
 * back: for as long as another app of Gmail's has its column (otherApp.ts).
 * With none of ours before it that has the margin Gmail gives it.
 */
export function leaveRow(doc: Document): void {
  const places = made.get(doc);
  for (const el of places ? inRow(places) : []) el.remove();
}

/**
 * Where the middle of Gmail's Refresh button would stand in our band: as
 * far from the left as in Gmail's own toolbar, which starts where our band
 * does. Gmail's column has no width while our list is on show, and what
 * stands at the left of its toolbar keeps its place all the same. None when
 * the button is not there or has no box.
 */
export function refreshSpot(view: HTMLElement): { x: number; y: number } | null {
  const column = gmailColumn(view.ownerDocument);
  const box = refreshButton(view)?.getBoundingClientRect();
  if (!column || !box?.width) return null;
  return { x: Math.round(box.left + box.width / 2 - column.getBoundingClientRect().left), y: BAND_H / 2 };
}

/** Our elements and our style sheet are taken off the page: Gmail as it is without us. */
export function unmount(doc: Document): void {
  leaveRow(doc);
  made.delete(doc);
  doc.getElementById(STYLE_ID)?.remove();
  setStage(doc, null);
  setPanel(doc, null);
  setGlide(doc, false);
  setDark(doc, false);
  setBehind(doc, false);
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
 * A colour is a dark one (Gmail in a dark theme has a dark card): what we
 * draw ourselves takes its dark colours then. False for one that cannot
 * be read.
 */
export function isDark(color: string): boolean {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color);
  if (!m) return false;
  return 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]) < 128;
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

/**
 * The middle of the page, for what is laid over it (the label picker): our
 * list with what stands beside it, from the top of our toolbar over it, which
 * is where Gmail's own part begins too; with no list of ours on show, what
 * Gmail has there, from under its toolbar.
 * `left`, `top` and `width` in the window, px: where it stands, not where it
 * shows while it glides there. None where nothing of that has a box.
 */
export function middleOf(doc: Document): { left: number; top: number; width: number } | null {
  const box = (el: Element | null | undefined): DOMRect | null => {
    const r = el?.getBoundingClientRect();
    return r?.width ? r : null;
  };
  const stage = stageOf(doc);
  const places = made.get(doc);
  const aside = asideOf(doc);
  if (stage !== 'list' && stage !== 'list-split' && stage !== 'read-split') {
    const r = box(mainView(doc)) ?? box(gmailColumn(doc));
    return r && { left: r.left - aside, top: r.top, width: r.width };
  }
  const list = box(places?.host);
  const last = stage === 'read-split' ? box(gmailColumn(doc)) : stage === 'list-split' ? box(places?.pane) : list;
  return list && { left: list.left - aside, top: list.top, width: (last ?? list).right - list.left };
}
