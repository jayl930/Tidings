/**
 * Where our own list stands on Gmail's page, and how Gmail's own column
 * gives way to it. Everything known about Gmail's markup for that is here.
 *
 * Gmail lays its page out as a row: its sidebar, then one column with
 * everything else (div.nH.bkK: lists, the reader, their toolbars). Our
 * list is an element of its own in that row, in front of the column
 * (tried on real Gmail, 2026-12-23):
 * - The column gives way by its width going to nothing. Taken out with
 *   display:none it comes back with wrong heights; at no width Gmail goes
 *   on loading and drawing in it as ever.
 * - An element in front of the column takes the 16px Gmail leaves between
 *   its sidebar and the column, so ours brings them along.
 * - With our list beside it at the width of Gmail's own split list, an
 *   email in the column stands where Gmail's split layout has it.
 *
 * What is on show is one word on the page's root element (STAGE), and the
 * style sheet below goes by it, so the whole page changes in one step:
 * - boot: nothing of ours is there yet. Gmail's column is kept out of
 *   sight so that its list never shows, and comes into sight by itself if
 *   our code never gets going.
 * - list: our list, across the whole width.
 * - list-split: our list at its split width, an empty pane beside it.
 * - read: Gmail's column alone, with the email.
 * - read-split: our list at its split width, Gmail's column beside it.
 * - native: Gmail's column alone, whatever it shows.
 */

/** The attribute on the page's root element that says what is on show. */
export const STAGE = 'data-tidings-stage';
export type Stage = 'boot' | 'list' | 'list-split' | 'read' | 'read-split' | 'native';

/** The ids of our own elements in Gmail's row. */
export const HOST_ID = 'tidings-list';
export const PANE_ID = 'tidings-pane';
const STYLE_ID = 'tidings-stage';

const COLUMN = 'div.nH.bkK';

/** Gmail's column: everything right of its sidebar. None while Gmail is not there yet. */
export const gmailColumn = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>(COLUMN);

const each = (stages: Stage[], rest: string): string => stages.map((s) => `html[${STAGE}="${s}"] ${rest}`).join(', ');

/** The style sheet that lays the page out by the stage. */
export const stageCss = (): string => `
@keyframes tidings-boot { to { visibility: visible; } }
html[${STAGE}="boot"] ${COLUMN} { visibility: hidden; animation: tidings-boot 0s linear 6s forwards; }
${each(['list', 'list-split'], COLUMN)} { flex: 0 0 0px !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
#${HOST_ID}, #${PANE_ID} { display: none; box-sizing: border-box; min-width: 0; align-self: stretch; margin: 0 0 16px 16px; background: var(--tidings-card, #fff); border-radius: 16px; overflow: hidden; }
${each(['list', 'list-split', 'read-split'], '#' + HOST_ID)} { display: flex; flex-direction: column; }
html[${STAGE}="list"] #${HOST_ID} { flex: 1 1 auto; margin-right: 16px; }
${each(['list-split', 'read-split'], '#' + HOST_ID)} { flex: 0 0 var(--tidings-split, 40%); }
html[${STAGE}="list-split"] #${PANE_ID} { display: block; flex: 1 1 auto; margin-right: 16px; }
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

/**
 * Our two elements stand in Gmail's row, in front of its column: the list's
 * host, then the empty pane of the split layout. Made once and put back
 * when Gmail builds its row anew. None while Gmail's column is not there.
 */
export function mount(doc: Document): { host: HTMLElement; pane: HTMLElement } | null {
  let host = doc.getElementById(HOST_ID);
  let pane = doc.getElementById(PANE_ID);
  // Everything is where it was put: nothing to look for.
  if (host && pane && host.nextElementSibling === pane && pane.nextElementSibling?.matches(COLUMN)) return { host, pane };
  const column = gmailColumn(doc);
  const row = column?.parentElement;
  if (!column || !row) return null;
  if (!host) {
    host = doc.createElement('div');
    host.id = HOST_ID;
    const head = doc.createElement('div');
    head.className = 'tidings-head';
    host.append(head);
  }
  if (!pane) {
    pane = doc.createElement('div');
    pane.id = PANE_ID;
  }
  if (host.nextElementSibling !== pane || pane.nextElementSibling !== column) {
    row.insertBefore(host, column);
    row.insertBefore(pane, column);
  }
  return { host, pane };
}

/** Our elements and our style sheet are taken off the page: Gmail as it is without us. */
export function unmount(doc: Document): void {
  doc.getElementById(HOST_ID)?.remove();
  doc.getElementById(PANE_ID)?.remove();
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

/** The width Gmail gave the list of its own split layout, as it wrote it on the list. None when it wrote none. */
export function splitWidth(view: HTMLElement): string | null {
  const list = view.querySelector<HTMLElement>('.Nr.Nm > .Nu.tf');
  const w = list?.style.width || list?.style.flexBasis || '';
  return /^\d+(\.\d+)?px$/.test(w) ? w : null;
}
