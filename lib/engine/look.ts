/**
 * How the rows of our own list look. They are copies of Gmail's rows, so
 * Gmail's own style sheet draws them first; the rules here make them the
 * rows of the structure in use (lib/gmail-dom/skin.ts, its row style B),
 * which is the approved look: soft rows without lines, rounded and inset
 * 8px from the card, the cursor and the ticks as a tint on the whole row,
 * a dot before the senders of unread mail, a clip where Gmail lists the
 * attachments. Everything known about Gmail's markup for that is here.
 * CSS only: nothing here runs per row.
 *
 * Two things go beyond the colours (measured live, 2026-12-24):
 * - Attachments: Gmail lists them as chips (.brd) under the subject, which
 *   makes such a row 80px high where the others are 40px. With the chips
 *   gone and the clip after the subject every row is as high as the next.
 *   With a subject longer than its line the clip was cut off with the end of
 *   it, and the row said nothing of its files (live 2026-12-25). So on such a
 *   row the subject and the clip share the line: the words give way, with
 *   dots, and the clip stays. Where it stands after a short one is unchanged.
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
import { HOST_ID, THEME } from './column';
import { GROWS, NEAR, ROW_INNER, SIZED } from './copy';
import { cursorGlideCss } from './cursorGlide';
import { inboxName } from './dom';

const STYLE_ID = 'tidings-look';
const CHIP_ID = 'tidings-look-chip';

const L = `#${HOST_ID}`;
const DARK = `html[${THEME}="dark"]`;

const CLIP =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7'/%3E%3C/svg%3E\")";

/** The style sheet for the rows of our list. */
export const lookCss = (): string => `
${L} { --tidings-row-hover: #f3f4f6; --tidings-row-cursor: #eef2f7; --tidings-row-picked: #d3e3fd; --tidings-row-both: #c3d7fb; --tidings-row-faint: #80868b; }
${DARK} ${L} { --tidings-row-hover: #ffffff14; --tidings-row-cursor: #ffffff1a; --tidings-row-picked: #a8c7fa3d; --tidings-row-both: #a8c7fa52; --tidings-row-faint: #ffffff80; }
/* Where our list stands is ours to say (lib/screen/still.ts): the browser holds no row of it in place by itself. */
${L} .${SIZED}, ${L} .${SIZED} .tf { overflow-anchor: none; }
${L} table.F.zt { margin: 0 8px; width: calc(100% - 16px) !important; }
${L} tr.zA { content-visibility: visible !important; contain-intrinsic-height: none !important; background: transparent !important; box-shadow: none !important; border-radius: 12px; transition: background-color 100ms; }
${L} .${SIZED} tr.zA:not([${NEAR}]) { content-visibility: auto !important; contain-intrinsic-height: var(${ROW_INNER}) !important; }
${L} tr.zA > td { background: transparent !important; box-shadow: none !important; border: 0 !important; }
${L} tr.zA td.PF > *, ${L} tr.zA td.PF::before { visibility: hidden !important; }
${L} tr.zA:hover { background: var(--tidings-row-hover) !important; }
${L} tr.zA.btb { background: var(--tidings-row-cursor) !important; }
${L} tr.zA.x7 { background: var(--tidings-row-picked) !important; }
/* Ticked rows next to each other join into one block; the cursor inside it is a shade deeper. */
${L} tr.zA.x7 + tr.zA.x7 { border-top-left-radius: 0; border-top-right-radius: 0; }
${L} tr.zA.x7:has(+ tr.zA.x7) { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
${L} tr.zA.x7.btb { background: var(--tidings-row-both) !important; }
/* Rows that glide apart lie over each other: the card's colour stands behind each, its own tint over that. (will-change: one that stays put is drawn in the order of the rows too, not under the one above it.) */
${L} .${GROWS} table.F tr.zA { background: linear-gradient(var(--tidings-row-own, transparent) 0 0), linear-gradient(var(--tidings-row-under, transparent) 0 0), var(--tidings-card, #fff) !important; transition: none; }
${L} .${GROWS} tr.zA[${NEAR}] { will-change: transform; }
${L} .${GROWS} tr.zA:hover { --tidings-row-own: var(--tidings-row-hover); }
${L} .${GROWS} tr.zA.btb { --tidings-row-own: var(--tidings-row-cursor); }
${L} .${GROWS} tr.zA.x7 { --tidings-row-own: var(--tidings-row-picked); }
${L} .${GROWS} tr.zA.x7.btb { --tidings-row-own: var(--tidings-row-both); }
${L} .${GROWS} tr.zA:not(:hover):not(.btb):not(.x7) { border-radius: 0 !important; }
${L} tr.zA td.yX { position: relative; padding-left: 14px !important; }
${L} tr.zE td.yX::before {
  content: ""; position: absolute; left: 2px; top: 50%; width: 5px; height: 5px; margin-top: -2.5px;
  border-radius: 50%; background: currentColor;
}
${L} tr.zA .y2 { color: var(--tidings-row-faint) !important; }
${chipCss('Inbox')}
${L} tr.zA .brd { display: none !important; }
/* Gmail marks the words of a search in the rows it finds: nobody here has searched. */
${L} tr.zA span.il { background: none !important; color: inherit !important; font-weight: inherit !important; }
${L} tr.zA:has(.brd) .bog { display: inline-flex !important; align-items: baseline; max-width: 100%; min-width: 0; overflow: hidden; vertical-align: bottom; }
${L} tr.zA:has(.brd) .bog > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${L} tr.zA:has(.brd) .bog::after {
  content: ""; display: inline-block; flex: none; position: relative; top: 2px; width: 13px; height: 13px; margin-left: 6px; vertical-align: -2px;
  background: currentColor; opacity: 0.55; -webkit-mask: ${CLIP} center / contain no-repeat; mask: ${CLIP} center / contain no-repeat;
}
${cursorGlideCss(L, CARDED)}${cardsCss()}`;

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
 * "Inbox", which it writes on the rows of a search, never does (as in the
 * structure in use): in English that stands in the fixed rules above, in the
 * page's language here.
 */
export function hideChip(doc: Document, label: string | null): void {
  const inbox = inboxName(doc);
  const css = [chipCss(label), chipCss(inbox === 'Inbox' ? null : inbox)].filter(Boolean).join('\n');
  let st = doc.getElementById(CHIP_ID);
  if (!st) {
    if (!css) return;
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
