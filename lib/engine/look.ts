/**
 * How the rows of our own list look. They are copies of Gmail's rows, so
 * Gmail's own style sheet draws them first; the rules here give them the
 * approved look: soft rows without lines, rounded and inset 8px from the card,
 * the cursor and the ticks as a tint on the whole row, a dot before the senders
 * of unread mail (on one line; none in the narrow rows beside an email), Gmail's clip where it lists the attachments. Everything known
 * about Gmail's markup for that is here. CSS only: nothing here runs per row.
 *
 * Two things go beyond the colours (measured live, 2026-12-24):
 * - Attachments: Gmail lists them as chips (.brd) under the subject, which
 *   makes such a row 80px high where the others are 40px. With the chips
 *   gone every row is as high as the next. Every row has a cell of 28px
 *   before its date for Gmail's clip, and on one with chips the clip is in it
 *   and hidden (live round 18). So it is shown there: files look the same
 *   on every row. (A clip of our own after the subject was not seen on the real
 *   page.)
 * - Gmail leaves rows that are out of sight undrawn when its list's frame
 *   carries a certain class (content-visibility: auto, with a guess of
 *   their height), and a copy of that frame may carry it when Gmail's own
 *   list on show does not. Rows counted by a guess changed their height as
 *   they came into sight, and the cursor's row stood out of sight after the
 *   list had been away. Ours go by no guess, whatever the frame says: they
 *   are all drawn until the height each of them has is known, and from then
 *   on the ones out of sight are left undrawn and counted as exactly that
 *   high, while the ones in sight are drawn by our own word (copy.ts:
 *   sizeRows, drawNear).
 *
 * The colours follow Gmail's theme by the word for it on the page's root
 * element (column.ts, THEME), set when our list's frame is made.
 *
 * What is different where the rows stand in cards (Home) is in cards.ts.
 */
import { CARDED, cardsCss } from './cards';
import { COLUMN, DRESSED, HOST_ID, THEME } from './column';
import { GROWS, NEAR, ROW_ALIGN, ROW_HIGH, ROW_INNER, SIZED } from './copy';
import { cursorGlideCss } from './cursorGlide';
import { inboxName } from './dom';

const STYLE_ID = 'tidings-look';
const CHIP_ID = 'tidings-look-chip';

const L = `#${HOST_ID}`;
/** The list of one of Gmail's own views, while it is in our look (dress.ts): Gmail's, but for how its rows look. */
const G = `[${DRESSED}] ${COLUMN}`;
const DARK = `html[${THEME}="dark"]`;

/** The rows of the list in `of`, ours or Gmail's own. */
const rowsCss = (of: string): string => `${of} table.F.zt { margin: 0 8px; width: calc(100% - 16px) !important; }
${of} tr.zA { background: transparent !important; box-shadow: none !important; border-radius: 12px; transition: background-color 100ms; }
${of} tr.zA > td { background: transparent !important; box-shadow: none !important; border: 0 !important; }
${of} tr.zA td.PF > *, ${of} tr.zA td.PF::before { visibility: hidden !important; }
${of} tr.zA:hover { background: var(--tidings-row-hover) !important; }
${of} tr.zA.btb { background: var(--tidings-row-cursor) !important; }
${of} tr.zA.x7 { background: var(--tidings-row-picked) !important; }
/* Ticked rows next to each other join into one block; the cursor inside it is a shade deeper. */
${of} tr.zA.x7 + tr.zA.x7 { border-top-left-radius: 0; border-top-right-radius: 0; }
${of} tr.zA.x7:has(+ tr.zA.x7) { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
${of} tr.zA.x7.btb { background: var(--tidings-row-both) !important; }
${of} tr.zA td.yX { position: relative; padding-left: 14px !important; }
/* Beside an email the names start where the subject does, as in Gmail, and unread mail is told by its bold letters alone (the owner, 2027-01-01). */
${of} .Zs tr.zA td.yX { padding-left: 0 !important; }
${of} .Zs tr.zE td.yX::before { content: none; }
${of} tr.zE td.yX::before {
  content: ""; position: absolute; left: 2px; top: 50%; width: 5px; height: 5px; margin-top: -2.5px;
  border-radius: 50%; background: currentColor;
}
${of} tr.zA .y2 { color: var(--tidings-row-faint) !important; }
${of} tr.zA .brd { display: none !important; }
${of} tr.zA:has(.brd) td.yf img.yE { display: inline !important; visibility: visible !important; }
`;

/** The style sheet for the rows of our list. */
export const lookCss = (): string => `
${L}, ${G} { --tidings-row-hover: #f3f4f6; --tidings-row-cursor: #eef2f7; --tidings-row-picked: #d3e3fd; --tidings-row-both: #c3d7fb; --tidings-row-faint: #80868b; }
${DARK} ${L}, ${DARK}${G} { --tidings-row-hover: #ffffff14; --tidings-row-cursor: #ffffff1a; --tidings-row-picked: #a8c7fa3d; --tidings-row-both: #a8c7fa52; --tidings-row-faint: #ffffff80; }
/* Where our list stands is ours to say (lib/screen/still.ts): the browser holds no row of it in place by itself. */
${L} .${SIZED}, ${L} .${SIZED} .tf { overflow-anchor: none; }
${rowsCss(L)}${L} tr.zA { content-visibility: visible !important; contain-intrinsic-height: none !important; }
${L} .${SIZED} tr.zA:not([${NEAR}]) { content-visibility: auto !important; contain-intrinsic-height: var(${ROW_INNER}) !important; height: var(${ROW_HIGH}) !important; box-sizing: border-box !important; }
/* The browser's own sheet has a cell take its vertical-align from its row by name (td { vertical-align: inherit }), and a row
   whose cells do that has every one of them styled anew whenever anything of its own style changes: nine cells for the one row
   at each frame of a glide, at each step of the cursor, under the mouse (tried in Chromium, 2027-01-02: 10 elements a frame
   for a row that glides, 1 so). Here the cells are told what the row has (sizeRows), so nothing is taken by name, and it looks
   the same. (:where: below every rule of Gmail's for a cell. Until a row was read it is taken by name as before.) */
:where(${L} tr.zA) > td { vertical-align: var(${ROW_ALIGN}, inherit); }
/* Rows that glide apart lie over each other: the card's colour stands behind each, its own tint over that. (will-change: one that stays put is drawn in the order of the rows too, not under the one above it.)
   The tint is the colour under all of it as well, though nothing of that is seen: a row at rest has nothing but it, and it comes over 100ms. With the card's colour there the mark of the cursor went out as the rows came to rest, and came back. */
${L} .${GROWS} table.F tr.zA { background: linear-gradient(var(--tidings-row-own, transparent) 0 0), linear-gradient(var(--tidings-row-under, transparent) 0 0), linear-gradient(var(--tidings-card, #fff) 0 0), var(--tidings-row-own, transparent) !important; transition: none; }
${L} .${GROWS} tr.zA[${NEAR}] { will-change: transform; }
${L} .${GROWS} tr.zA:hover { --tidings-row-own: var(--tidings-row-hover); }
${L} .${GROWS} tr.zA.btb { --tidings-row-own: var(--tidings-row-cursor); }
${L} .${GROWS} tr.zA.x7 { --tidings-row-own: var(--tidings-row-picked); }
${L} .${GROWS} tr.zA.x7.btb { --tidings-row-own: var(--tidings-row-both); }
${L} .${GROWS} tr.zA:not(:hover):not(.btb):not(.x7) { border-radius: 0 !important; }
/* Gmail marks the words of a search in the rows it finds: nobody here has searched. */
${L} tr.zA span.il { background: none !important; color: inherit !important; font-weight: inherit !important; }
${rowsCss(G)}${cursorGlideCss(L, CARDED)}${cardsCss()}`;

/** Our style sheet for the rows is on the page (once). */
export function installLook(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = lookCss();
  (doc.head ?? doc.documentElement).append(st);
}

/** A text as CSS takes it between quotes. */
export const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

/** The rule that takes the chip of `label` off every row of ours. */
export function chipCss(label: string | null): string {
  return label === null ? '' : `${L} tr.zA div.ar.as:has(> .at[title=${quoted(label)}]) { display: none !important; }`;
}

/**
 * The bundle on screen is that of `label`: its own chip says nothing on
 * its rows, and is not shown there. None: every label shows. Gmail's chip
 * "Inbox", which it writes on the rows of a search, in English or as the page
 * calls it, is not shown either, but in "View all" (`inbox`): there it is all
 * that tells mail of the inbox from archived mail, and that e has done its work
 * (live round 19).
 */
export function hideChip(doc: Document, label: string | null, inbox = false): void {
  const names = new Set([label, ...(inbox ? [] : ['Inbox', inboxName(doc)])]);
  const css = [...names].map(chipCss).filter(Boolean).join('\n');
  let st = doc.getElementById(CHIP_ID);
  if (!st) {
    st = doc.createElement('style');
    st.id = CHIP_ID;
    (doc.head ?? doc.documentElement).append(st);
  }
  if (st.textContent !== css) st.textContent = css;
}

/**
 * A row leaves a bundle that another one takes the place of: it keeps its
 * chips as they show now, whatever `hideChip` is told next. (The chip of
 * its own bundle came up on it otherwise, and the subject jumped aside.)
 */
export function keepChips(row: HTMLElement): void {
  const view = row.ownerDocument.defaultView;
  for (const chip of view ? row.querySelectorAll<HTMLElement>('div.ar.as') : []) chip.style.setProperty('display', view!.getComputedStyle(chip).display, 'important');
}

/** Our style sheets for the rows are taken off the page. */
export function removeLook(doc: Document): void {
  doc.getElementById(STYLE_ID)?.remove();
  doc.getElementById(CHIP_ID)?.remove();
}
