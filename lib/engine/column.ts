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
 * panel of bundles before it. The divider is 3px wide, with a 1px line in its
 * middle (Gmail's own 5px one with its two lines taken off, measured live
 * 2026-12-24). So our list and what stands beside it share 2px more than
 * Gmail's own split list and pane do. About all of them:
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
 * - boot: our list is not there yet. Gmail's column is kept out of sight so
 *   that its list never shows, and comes into sight by itself if our code
 *   never gets going. How a tab looks meanwhile has a word of its own
 *   (FIRST), where that is known from the last time: laid out as in `list` or
 *   `list-split`, with grey shapes in our list's place, or, in a tab opened
 *   on an email, Gmail's card with nothing in it yet. Rows of ours that are
 *   drawn meanwhile are not in sight either: they come with the next word.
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
 * rounding on its left side (264px wide, the rail 64px). With it there, nothing
 * after it has a left margin: our list and Gmail's column start where the panel
 * ends. Folded or given another width by the user, it glides there (GLIDE).
 * Folded by an email it has its width at once, and what stands beside it is
 * shown gliding over (glide.ts).
 *
 * Our list's element holds, from the top: the place of the header of the
 * bundle on screen, a band for the toolbar (38px, for the rows to start where
 * the approved look has them) with ours in it (bar.ts), and the rows.
 */

import { mainView, OUR_LIST } from './dom';

/** The attribute on the page's root element that says what is on show. */
export const STAGE = 'data-tidings-stage';
export type Stage = 'boot' | 'list' | 'list-split' | 'read' | 'read-split' | 'native';

/** The attribute on the page's root element that says how the tab looks in stage `boot`. Absent: nothing is known of it, and Gmail's column alone is out of sight. */
export const FIRST = 'data-tidings-first';
export type First = 'list' | 'list-split' | 'email';

/** On each of our elements in Gmail's row that the first script of the tab put there (lib/app/boot.ts), until the one that starts everything takes it over (`mount`). */
export const EARLY = 'data-tidings-early';

/** The attribute on the page's root element that is there while what Gmail has on show is ours and not the user's: it was sent there behind our list (away.ts). */
export const BEHIND = 'data-tidings-behind';
/**
 * On Gmail's "Loading…" notice itself (body > div.vY, always in the page) while what Gmail loads is for us, behind our
 * list: it is out of sight. (By its visibility: whoever reads the notice goes by its class.) Not on the root element:
 * a rule that hangs on the root and ends in `*` has the browser work out the style of every element of the page anew
 * each time the mark comes or goes, and it does twice at each step from one email to the next (in the stand-in's
 * inbox of 500 rows 1,347 elements and 7.8ms at the key, and as much again when the email is up; 112 and 1.4ms with
 * the mark on the notice, 2027-01-02).
 */
export const OURS_LOADS = 'data-tidings-loads';

/** The attribute on the page's root element that says Gmail is in a dark theme ("dark"). Absent: a light one. */
export const THEME = 'data-tidings-theme';

/** The attribute on the page's root element that says how the panel of bundles stands. Absent: no panel. */
export const PANEL = 'data-tidings-panel';
/** On the root element while the list of one of Gmail's own views is on show in our look (dress.ts). */
export const DRESSED = 'data-tidings-dressed';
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

/** The ids of our own elements in Gmail's row. (The list's is said in dom.ts, with what may never stand in it.) */
export const PANEL_ID = 'tidings-panel';
export const HOST_ID = OUR_LIST;
export const DIVIDE_ID = 'tidings-divide';
/** The header over the list of one of Gmail's own views (dress.ts), in Gmail's column. */
export const VIEW_HEAD_ID = 'tidings-view-head';
export const PANE_ID = 'tidings-pane';
const STYLE_ID = 'tidings-stage';

export const COLUMN = 'div.nH.bkK';
/** Gmail's menu, at the left of the row. */
const MENU = '[role="navigation"]';

/** The root element at a stage: by its word, or, in the first moment of a tab, as the one that looks like it. */
const at = (s: Stage): string[] => [`html[${STAGE}="${s}"]`, ...(s === 'list' || s === 'list-split' ? [`html[${STAGE}="boot"][${FIRST}="${s}"]`] : [])];
const each = (stages: Stage[], rest: string): string => stages.flatMap(at).map((root) => `${root} ${rest}`).join(', ');

/** The style sheet that lays the page out by the stage, and by how the panel stands. */
export const stageCss = (): string => `
@keyframes tidings-boot { to { visibility: visible; } }
html[${STAGE}="boot"] ${COLUMN} { visibility: hidden; animation: tidings-boot 0s linear 6s forwards; }
html[${STAGE}="boot"][${FIRST}="email"] ${COLUMN} { visibility: visible; animation: none; }
html[${STAGE}="boot"][${FIRST}="email"] ${COLUMN} > div.nH > * { visibility: hidden; animation: tidings-boot 0s linear 6s forwards; }
${each(['boot', 'native', 'read'], COLUMN).replace(/html\[/g, `html:not([${PANEL}])[`)} { margin-left: 16px; }
${each(['list', 'list-split'], COLUMN)} { flex: 0 0 0px !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
html[${BEHIND}][${STAGE}="native"] ${COLUMN} > div.nH > * { visibility: hidden !important; }
html[${DRESSED}] ${COLUMN} > div.nH { border-top-left-radius: 0 !important; border-top-right-radius: 0 !important; }
/* (Gmail's own sheet gives the list the height the window would leave it without a header, and its end was cut off by 16px or
   more: it is as high as the part it scrolls in. Live 2026-12-31.) */
html[${DRESSED}] ${COLUMN} div.Tm > .aeF, html[${DRESSED}] ${COLUMN} div.Tm .aeF > .nH, html[${DRESSED}] ${COLUMN} div.Tm .aeF .bGI { height: 100% !important; }
#${VIEW_HEAD_ID} { box-sizing: border-box; min-height: 60px; border-radius: 16px 16px 0 0; background: var(--tidings-card, #fff); }
body > div.vY[${OURS_LOADS}], body > div.vY[${OURS_LOADS}] * { visibility: hidden !important; }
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
${each(['list'], '#' + HOST_ID)} { flex: 1 1 auto; border-radius: 16px; }
${each(['list-split', 'read-split'], '#' + HOST_ID)} { flex: var(--tidings-list-grow, 40) 0 0px; min-width: 360px; border-radius: 16px 0 0 16px; }
#${DIVIDE_ID} { --tidings-divide: #e3e6ea; }
html[${THEME}="dark"] #${DIVIDE_ID} { --tidings-divide: #ffffff1f; }
${each(['list-split', 'read-split'], '#' + DIVIDE_ID)} { display: block; flex: 0 0 3px; background: linear-gradient(var(--tidings-divide), var(--tidings-divide)) center / 1px 100% no-repeat var(--tidings-card, #fff); }
${each(['list-split'], '#' + PANE_ID)} { display: block; flex: var(--tidings-pane-grow, 60) 0 0px; min-width: 344px; border-radius: 0 16px 16px 0; }
#${HOST_ID} > .tidings-head { display: block; flex: 0 0 auto; min-height: 60px; }
#${HOST_ID} > .tidings-band { position: relative; flex: 0 0 ${BAND_H}px; }
html[${STAGE}="boot"] #${HOST_ID} > :not(.tidings-head):not(.tidings-band) { visibility: hidden; }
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
  // (Once anything else is on show the first moment is over.)
  if (stage !== 'boot') setFirst(doc, null);
}

/** How the tab looks until our list is there. Null: nothing is known of that. */
export function setFirst(doc: Document, first: First | null): void {
  const root = doc.documentElement;
  if (first === null) root.removeAttribute(FIRST);
  else if (root.getAttribute(FIRST) !== first) root.setAttribute(FIRST, first);
}

export const firstOf = (doc: Document): First | null => doc.documentElement.getAttribute(FIRST) as First | null;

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

/** What Gmail loads is for us, behind what is on show, or the user waits for it. (The notice stands right under the body: the page is not gone through for it.) */
export function setLoads(doc: Document, on: boolean): void {
  for (let el = doc.body?.firstElementChild ?? null; el; el = el.nextElementSibling) if (el.localName === 'div' && el.classList.contains('vY')) el.toggleAttribute(OURS_LOADS, on);
}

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

/** They stand there one after the other, right before Gmail's column. */
const inPlace = (p: Places): boolean => {
  const row = inRow(p);
  return row.every((el, i) => (i + 1 < row.length ? el.nextElementSibling === row[i + 1] : !!el.nextElementSibling?.matches(COLUMN)));
};

/**
 * Gmail's column: everything right of its menu. None while Gmail is not there yet. With our own elements in its row it
 * is the one right after the last of them, and is had from that: the page is gone through for it only while they are
 * not there.
 */
export const gmailColumn = (doc: Document): HTMLElement | null => {
  const next = made.get(doc)?.pane.nextElementSibling;
  return next?.matches(COLUMN) ? (next as HTMLElement) : doc.querySelector<HTMLElement>(COLUMN);
};

/**
 * Where what stands in Gmail's column is asked for: that column, and the whole page only while there is none. Our
 * list stands before the column in the page, with a copy of a row for every conversation: what is asked of the whole
 * page for something in the column goes through all of those first, and through all of the page where it is not there.
 * (The subject of the email that is up was asked for so 13 to 16 times at every step from one email to the next:
 * 6 of the 43ms of script such a step cost beside a list of 500 rows, 2027-01-02.)
 */
export const inColumn = (doc: Document): ParentNode => gmailColumn(doc) ?? doc;

/**
 * Our elements stand in Gmail's row, in front of its column: the panel,
 * the list's host, the divider, the empty pane. Made once and put back
 * when Gmail builds its row anew. None while Gmail's column is not there.
 *
 * Those the first script of the tab put there (`early`: this is that one)
 * are taken over as they stand, with what is drawn in them, so that nothing
 * of it leaves the page for a moment.
 */
export function mount(doc: Document, early = false): Places | null {
  let places = made.get(doc) ?? null;
  const claim = (el: HTMLElement): HTMLElement => (early || el.removeAttribute(EARLY), el);
  // Everything is where it was put: nothing to look for.
  if (places && inPlace(places)) {
    inRow(places).forEach(claim);
    return places;
  }
  const column = gmailColumn(doc);
  const row = column?.parentElement;
  if (!column || !row) return null;
  // (Gmail builds its page piece by piece: the row is the one with its menu in it.)
  if (early && ![...row.children].some((x) => x !== column && (x.matches(MENU) || x.querySelector(MENU)))) return null;
  if (!places) {
    const el = (id: string): HTMLElement => {
      const there = doc.getElementById(id);
      if (there?.hasAttribute(EARLY)) return claim(there);
      // (One left behind by an earlier run of this code, after the extension was reloaded under the tab, goes.)
      there?.remove();
      const div = doc.createElement('div');
      div.id = id;
      div.toggleAttribute(EARLY, early);
      return div;
    };
    const host = el(HOST_ID);
    const part = (name: string): HTMLElement => {
      const there = [...host.children].find((x) => x.className === name) as HTMLElement | undefined;
      if (there) return there;
      const div = doc.createElement('div');
      div.className = name;
      host.append(div);
      return div;
    };
    places = { panel: el(PANEL_ID), host, head: part('tidings-head'), band: part('tidings-band'), divide: el(DIVIDE_ID), pane: el(PANE_ID) };
    made.set(doc, places);
  }
  if (!inPlace(places)) for (const el of inRow(places)) row.insertBefore(el, column);
  return places;
}

/** The colour of Gmail's card, as our own has it (white, where Gmail's could not be told). */
export const cardOf = (doc: Document): string => doc.documentElement.style.getPropertyValue('--tidings-card').trim() || '#fff';

/** How the page was laid out the last time, as far as its style sheet goes by it. */
export interface Laid {
  /** The panel's width, px. Null: folded to its rail. */
  width: number | null;
  /** The colour of Gmail's card. */
  card: string;
  /** How our list and the pane beside it share the width. */
  shares: { list: number; pane: number } | null;
}

/** The page is laid out as it was then, in the first moment of a tab: `first` says how it looks until our list is there, 'native' that Gmail's own view is on show. */
export function layFirst(doc: Document, was: Laid, first: First | 'native', dark: boolean): void {
  const { style } = doc.documentElement;
  style.setProperty('--tidings-card', was.card);
  if (was.width !== null) style.setProperty('--tidings-panel-w', `${was.width}px`);
  if (was.shares) {
    style.setProperty('--tidings-list-grow', String(was.shares.list));
    style.setProperty('--tidings-pane-grow', String(was.shares.pane));
  }
  setDark(doc, dark);
  setPanel(doc, was.width === null ? 'rail' : 'wide');
  if (first === 'native') setStage(doc, 'native');
  else setFirst(doc, first);
}

/** Nobody has taken over what the first script put in Gmail's row. */
export const unclaimed = (doc: Document): boolean => !!doc.getElementById(PANEL_ID)?.hasAttribute(EARLY);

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
  // (What the first script put there and nobody took over goes as well, for good.)
  for (const id of [PANEL_ID, HOST_ID, DIVIDE_ID, PANE_ID]) {
    const el = doc.getElementById(id);
    if (el?.hasAttribute(EARLY)) el.remove();
  }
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
  setLoads(doc, false);
  // (Whatever of ours was written on the page's root for its style sheets, by whichever part.)
  const { style } = doc.documentElement;
  for (let i = style.length - 1; i >= 0; i--) if (style[i]?.startsWith('--tidings-')) style.removeProperty(style[i]!);
}

/**
 * The colour of the card Gmail's lists stand on (it follows Gmail's theme),
 * for our own. None when it cannot be told.
 */
export function cardColor(view: HTMLElement): string | null {
  for (let el: HTMLElement | null = view; el && !el.matches(COLUMN); el = el.parentElement) {
    const color = colorOf(el);
    if (color) return color;
  }
  return null;
}

/** The colour an element of the page is painted in. Null: none, what is behind it is seen. */
export function colorOf(el: Element): string | null {
  const color = el.ownerDocument.defaultView?.getComputedStyle(el).backgroundColor;
  return color && color !== 'transparent' && !/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(color) ? color : null;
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
