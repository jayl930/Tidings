/**
 * Right split with an email open, in a bundle (Jay's pick H6, 2026-12-16):
 * our header and Gmail's toolbar stay over the list column only, and the
 * reading pane goes up to the top of the list card (about 98px taller).
 *
 * Gmail's main column holds [our header slot][toolbar .G-atb]...[split row
 * .Nr]. The split row is pulled up over the header and toolbar by their
 * height, the list column gives that height back as a top border (its rows
 * stay where they were, and they never scroll under the header), and the
 * header and toolbar shrink to the list column's width above it. Gmail's own
 * resize handler then sizes both panes to the new top (live 2026-12-16: the
 * panes grew 794 -> 892px and the rows did not move).
 *
 * The email's own actions (archive ... More) sit over the email, on the
 * toolbar's line at the pane's right end, and the list's toolbar keeps
 * Select and Refresh as it has with no email open (Jay's pick B,
 * 2026-12-16). The buttons stay Gmail's own: the toolbar's action row is
 * only widened to the pane's right end, with the actions pushed to its end
 * and Refresh shown again. The subject's lines flow around them. With rows
 * ticked the actions are for those rows, so they stay over the list.
 *
 * Motion: Gmail's toolbar items right of the list (Showing most recent,
 * pager, split toggle, input tools) dissolve where they were (120ms) on open
 * and fade back (200ms) on close; our header's icons ride the list's right
 * edge (200ms).
 */
import { DARK, IN_BUNDLE, toolbarAnchor } from './skin';
import { PANE_EMPTY_CLASS, SPLIT_PANE } from './reader';
import { nudgeGmailLayout } from './layout';
import { slow } from '../debug';

export const READ_TOP = 'gb-read-top';
const SLOT = '.gmail-bundles-header-slot';
/** Gmail's toolbar group right of its actions (live 2026-12-16: float right in `.nH.aqK`). */
const RIGHT = '.Cr.aqJ';
const EASE = 'cubic-bezier(.2,0,0,1)';
const STYLE_ID = 'gmail-bundles-read-top';
const TIGHT = 'gb-tb-tight';
/** One of Gmail's actions left out because even squeezed they don't fit the list. */
const DROP = 'gb-tb-drop';
/**
 * Still too narrow at the smallest spacing (a list under ~370px, live
 * 2026-12-16): the least used actions go first, so More (⋮) always shows
 * (Jay's pick 2026-12-16). Gmail's act ids, not their localized names:
 * Automate, Add to Tasks, Snooze, Report spam, Move to, then Labels (l does it too).
 */
const DROP_ORDER = ['[act="358"]', '[act="95"]', '[act="290"]', '[act="9"]', '[act="8"]', '.mw'];

const B = `body.${IN_BUNDLE}.${READ_TOP} div[role="main"]`;
/** Reading with no rows ticked in the list: the email's actions go over the email. */
const A = `${B}:not(:has(.Nu.tf tr.zA.x7)):not(:has(.G-atb.gb-acts-list))`;
/** On the toolbar: the pane is too narrow for the email's actions, so they stay over the list. */
const ACTS_LIST = 'gb-acts-list';
/** Gmail's block that holds the open email's subject and label chips. */
const SUBJECT = '.ha:has(> h2.hP)';
const CSS = `
${B} .Nr { margin-top: calc(-1 * var(--gb-read-h, 0px)) !important; }
${B} .Nr > .Nu.tf { border-top: var(--gb-read-h, 0px) solid transparent !important; box-sizing: border-box !important; }
${B} ${SLOT}, ${B} .G-atb { width: var(--gb-list-w, auto) !important; box-sizing: border-box !important; }
/* Gmail's toolbar is positioned (relative): above the list's top border, which comes later in the page. */
${B} .G-atb { position: relative; padding-right: 8px !important; }
/* Gmail's email actions are cut at the list's edge, never drawn over the email. */
${B} .G-atb > .aqK { overflow: hidden; }
/* A list too narrow for Gmail's email actions (536px, live 2026-12-16): the
   space around each 20px icon (12px a side) and between groups (20px)
   shrinks so all of them stay, down to 4px. */
${B} .G-atb.${TIGHT} .Cq .G-Ni { margin-left: calc(-1 * var(--gb-tb-m, 12px)) !important; }
${B} .G-atb.${TIGHT} .Cq .G-Ni.G-aE { margin-right: var(--gb-tb-g, 20px) !important; }
${B} .G-atb .Cq .T-I.${DROP} { display: none !important; }
${B} .G-atb.${TIGHT} .Cq .T-I { margin-left: var(--gb-tb-m, 12px) !important; margin-right: var(--gb-tb-m, 12px) !important; }
/* The email's actions over the email (see the top of this file): the action
   row reaches the pane's right end, Select and Refresh first, the rest at the
   end. Gmail hides Refresh while an email is open: shown again. */
${A} .G-atb > .aqK { width: var(--gb-acts-room, auto) !important; overflow-x: clip !important; overflow-y: visible !important; }
${A} .G-atb .G-tF { width: var(--gb-acts-w, auto) !important; }
${A} .G-atb .G-tF > * { order: 2; }
${A} .G-atb .G-tF > :first-child { order: 0; }
${A} .G-atb .G-tF > .G-Ni:has([act="20"]) { order: 1; display: flex !important; margin-right: auto !important; }
/* The empty part of that row lies over the label chips: clicks there go to
   the chips (live 2026-12-22, QA Q162: neither a chip nor its x could be
   clicked). The buttons themselves still take theirs. */
${A} .G-atb > .aqK { pointer-events: none; }
${A} .G-atb .G-tF > * { pointer-events: auto; }
/* They scroll away with the email, tied to the pane's own scroll: the browser
   moves both in the same frame. Moved from a scroll listener they came a frame
   or more after the email, and shook against it (Jay 2026-12-22). One px a
   px of scroll, over a range that takes them far out of sight. */
${A} { timeline-scope: --gb-pane; }
/* No bounce past the email's ends on a Mac: it moves the email alone. The
   email scrolls off the main thread, as the actions do, or they part by a frame. */
${A} ${SPLIT_PANE} { scroll-timeline: --gb-pane block; overscroll-behavior-y: none; will-change: scroll-position; }
@keyframes gb-acts-scroll {
  from { transform: translateY(var(--gb-acts-y, 0px)); }
  to { transform: translateY(calc(var(--gb-acts-y, 0px) - 10000px)); }
}
${A} .G-atb .G-tF > :not(:first-child):not(:has([act="20"])) { animation: gb-acts-scroll linear both; animation-timeline: --gb-pane; animation-range: 0px 10000px; }
/* Cut at the pane's top once they are up there: by the row they stand in,
   which stays put. */
${A} .G-atb .G-tF { clip-path: inset(var(--gb-acts-clip, -200px) -100px -3000px -100px); }
/* Gmail's dark themes draw these icons white for its dark toolbar, but the
   email under them stays white (live 2026-12-20: they vanished). Black here,
   at Gmail's own 0.7 opacity: about Gmail's light-theme grey, and the hover
   backdrop turns dark with them. */
${A.replace('body.', `body.${DARK}.`)} .G-atb .G-tF > :not(:first-child):not(:has([act="20"])) { filter: brightness(0); }
/* The subject keeps its whole width: its label chips go on their own line
   under it, and the chips and the actions always share one line (Jay
   2026-12-17): the toolbar's line, or lower when a long subject reaches it. */
/* Our measure gives the chips their width, and they take none in Gmail's
   layout (the negative margin): as wide as all of them on one line, two long
   nested labels pushed Gmail's icons, and our actions after them, past the
   pane's right edge, and the email scrolled sideways (Jay 2026-12-23). They
   wrap, and one longer than the pane ends in "...". */
${A} .Nu.S3 ${SUBJECT} { display: flow-root; }
${A} .Nu.S3 ${SUBJECT} > h2.hP + *:has(.hN) { display: flex !important; flex-wrap: wrap !important; width: var(--gb-chips-w, 80px); margin-right: calc(-1 * var(--gb-chips-w, 80px)) !important; margin-top: var(--gb-chip-dy, 0px) !important; }
${A} .Nu.S3 ${SUBJECT} > h2.hP + *:has(.hN) > * { flex-shrink: 0; max-width: var(--gb-chips-line, none); box-sizing: border-box; }
/* Gmail nests a chip as .ahR > .wYeeg > div > .hN, its x in a second .wYeeg (live 2026-12-23). */
${A} .Nu.S3 ${SUBJECT} > h2.hP + * .ahR > :has(.hN) { min-width: 0; }
${A} .Nu.S3 ${SUBJECT} > h2.hP + * .ahR > :has(.hO) { flex-shrink: 0; }
${A} .Nu.S3 ${SUBJECT} > h2.hP + * .hN { max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; }
/* Gmail's Reply / Forward bar sticks to the pane's bottom with no z-index of
   its own, and parts of the buttons in a message's header (emoji, reply, More)
   have 1: they were drawn over the bar as they scrolled behind it (live
   2026-12-23, Jay). */
${B} ${SPLIT_PANE} .btDi4d { z-index: 2; }
/* Out of the toolbar's flow and gone. The dissolve shows it where it was for
   its 120ms (syncReadTop, so nothing here is !important); then it sits inside
   the toolbar. Left where it was, it stuck out of the page once Gmail drew it
   wider (Refresh while reading): hidden, but the whole page got a sideways
   scrollbar (live 2026-12-22, QA Q150). */
${B} .G-atb ${RIGHT} { position: absolute; left: 0; top: 0; max-width: 100%; max-height: 100%; overflow: hidden; visibility: hidden; pointer-events: none; }
`;

let on = false;
let column: HTMLElement | null = null;
let list: HTMLElement | null = null;
let ro: ResizeObserver | null = null;
let watchedPane: HTMLElement | null = null;
let mo: MutationObserver | null = null;
let running: Animation[] = [];
let flipObs: ResizeObserver | null = null;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  document.head.append(st);
}

function reduced(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function slotEl(): HTMLElement | null {
  const s = document.querySelector<HTMLElement>(SLOT);
  return s && s.style.display !== 'none' && s.parentElement?.closest('div[role="main"]') ? s : null;
}

function acts(slot: HTMLElement | null): HTMLElement | null {
  return slot?.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector<HTMLElement>('.bh-acts') ?? null;
}

interface Split {
  bar: HTMLElement;
  nr: HTMLElement;
  list: HTMLElement;
  pane: HTMLElement;
}

/** Gmail's toolbar and its side-by-side split row below it, in one column. */
function split(): Split | null {
  const bar = toolbarAnchor();
  const nr = bar?.parentElement?.querySelector<HTMLElement>(':scope > .Nr');
  const list = nr?.querySelector<HTMLElement>(':scope > .Nu.tf');
  const pane = nr?.querySelector<HTMLElement>(`:scope > ${SPLIT_PANE}`);
  if (!bar || !nr || !list || !pane) return null;
  return { bar, nr, list, pane };
}

/** Is the pane on screen beside the list (not hidden by us, not Gmail's split below the list)? */
function paneBeside(s: Split): boolean {
  if (s.nr.classList.contains(PANE_EMPTY_CLASS) || s.pane.offsetParent === null) return false;
  return Math.abs(s.pane.offsetTop - s.list.offsetTop) < 2;
}

/** Height of everything above the split row in its column, from our header down. */
function topHeight(s: Split, slot: HTMLElement | null): number {
  let h = 0;
  for (let el = (slot ?? s.bar) as Element | null; el && el !== s.nr; el = el.nextElementSibling) {
    if (!(el instanceof HTMLElement)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') continue;
    h += el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  }
  return h;
}

/*
 * A custom property set on an element restyles everything inside it before
 * the next read of the page. So each goes on the smallest element that uses
 * it: Gmail's toolbar (.G-atb) for the actions' ones, the email's subject
 * block for the ones that wrap its lines, our header's slot and the toolbar
 * for the list's width, and the column only for the split row's pull. On the column, each of the many writes
 * of an open restyled the whole list and email (3-5ms each in real Gmail).
 */
function setVar(el: HTMLElement, name: string, px: number) {
  const v = `${Math.round(px * 100) / 100}px`;
  if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v);
}

/**
 * The list's width, on the two it sizes (our header and Gmail's toolbar). On
 * the column it restyled the list and the email after the panel's fold, in
 * the open's frame: the most costly write left there (QA 2026-12-17, item 8).
 */
function setListW(bar: HTMLElement, slot: HTMLElement | null, w: number) {
  setVar(bar, '--gb-list-w', w);
  if (slot) setVar(slot, '--gb-list-w', w);
}

/**
 * What the measures below read. Each of them writes custom properties on
 * Gmail's column, and every write makes the browser restyle the whole column
 * (list and email) before the next read: 3-5ms each in real Gmail. Opening an
 * email ran them five times in its frame (the open, the fold, Gmail's resize,
 * two observers), 36ms of the ~60ms we added to Gmail's own open (QA
 * 2026-12-17, item 8). Unchanged, they would write the same values: skip.
 */
let lastKey = '';
let lastSubject: Element | null = null;
function inputs(s: Split, slot: HTMLElement | null): string {
  const subject = s.pane.querySelector<HTMLElement>(SUBJECT);
  const h2 = subject?.querySelector<HTMLElement>(':scope > h2.hP');
  const fresh = subject !== lastSubject;
  lastSubject = subject;
  return [
    fresh ? Math.random() : 'same',
    s.list.offsetWidth,
    // Offsets, not boxes: while the split glides (transforms), boxes move every frame and nothing changed.
    s.pane.offsetLeft, s.pane.offsetTop, s.pane.offsetWidth, s.pane.offsetHeight,
    // The pane's own scrollbar (16px) comes once the email is longer than the
    // pane, its pictures loaded: Gmail's icons move left by it (Q154).
    s.pane.clientWidth,
    subject?.offsetHeight ?? -1, h2?.offsetHeight ?? -1, h2?.nextElementSibling?.querySelectorAll('.hN').length ?? -1,
    s.pane.querySelectorAll('[aria-label]').length,
    s.bar.className, s.bar.offsetWidth, s.bar.offsetHeight, s.bar.querySelector('.G-tF')?.childElementCount ?? -1,
    // Where the email's actions start: Gmail changes its buttons after the
    // email loads (live 2026-12-19: one group 44px narrower ~100ms after the
    // open), which moves them and changes the room left for the label chips.
    leadX(s.bar),
    slot?.offsetHeight ?? -1,
    !!s.list.querySelector('tr.zA.x7'),
  ].join('|');
}

/** Keep the header and toolbar as wide as the list column, and the split row's pull as tall as them. */
function measure() {
  const t0 = performance.now();
  measureOnce();
  slow('reading layout measure', t0);
}
function measureOnce() {
  if (!on || !column || !list?.isConnected) return;
  const s = split();
  if (!s || s.list !== list) return;
  const slot = slotEl();
  const key = inputs(s, slot);
  if (key === lastKey) return;
  setListW(s.bar, slot, list.offsetWidth);
  if (list.querySelector('tr.zA.x7')) fitToolbar(s.bar, column);
  else actsOverEmail(s, column);
  const h = topHeight(s, slot);
  if (column.style.getPropertyValue('--gb-read-h') !== `${h}px`) {
    setVar(column, '--gb-read-h', h);
    nudgeGmailLayout();
  }
  // What it all settled to (our writes move some of what was read).
  lastKey = inputs(s, slot);
}

/** Once, at the end of this task: after the panel's fold and Gmail's resize that come later in it. */
let measureQueued = false;
function measureSoon() {
  if (measureQueued) return;
  measureQueued = true;
  queueMicrotask(() => {
    measureQueued = false;
    measure();
  });
}

/** Where the actions start from as the email scrolls, and where they are cut (the scroll itself moves them: gb-acts-scroll). */
function placeActs(pane: HTMLElement, col: HTMLElement) {
  const atb = col.querySelector<HTMLElement>('.G-atb');
  const row = atb?.querySelector<HTMLElement>('.G-tF');
  if (!atb || !row) return;
  setVar(atb, '--gb-acts-y', actsDrop);
  // The pane's top, from the row's.
  setVar(atb, '--gb-acts-clip', pane.getBoundingClientRect().top - row.getBoundingClientRect().top);
}

/**
 * How far below the toolbar's line the actions sit, to stay on the chips'
 * line under a subject long enough to reach the toolbar's line (else 0).
 */
let actsDrop = 0;
/** Space between a subject's last line and its chips with no chips (Gmail's chips' own top margin, about). */
const NO_CHIPS_GAP = 8;
/** Room between the last label chip and the first email action, and the least the chips get. */
const CHIPS_GAP = 12;
const CHIPS_MIN_W = 80;
/** Space between the actions and chips put on their own line under them. */
const CHIPS_BELOW_GAP = 4;
/** Room the actions leave at the pane's left edge (as the subject's own indent, at least). */
const PANE_PAD = 24;

/** Width the email's actions need, measured when last over the email. */
let actsNeed = 0;

/** The leftmost email action's x in its row as laid out (no transforms), or -1. */
function leadX(bar: HTMLElement): number {
  const row = bar.querySelector<HTMLElement>('.G-tF');
  return (row && leadAction(row)?.offsetLeft) ?? -1;
}

/** The leftmost of the email's actions on screen (after Select and Refresh). */
function leadAction(row: HTMLElement): HTMLElement | undefined {
  return [...row.children].slice(1).find((c): c is HTMLElement => c instanceof HTMLElement && c.offsetWidth > 0 && !c.querySelector('[act="20"]'));
}

/**
 * Size the action row to end where Gmail's own icons above the email end
 * (Print, In new window), and make the subject's lines go around the actions.
 * Positions inside the pane are taken as if it were not scrolled.
 */
/** The email's actions while they sit over the email (B), for the ↓ / ↑ motion; none otherwise. */
export function actsOverEmailNow(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`${A} .G-atb .G-tF > :not(:first-child):not(:has([act="20"]))`)]
    .filter((e) => e.offsetWidth > 0);
}

function actsOverEmail(s: Split, col: HTMLElement) {
  const row = s.bar.querySelector<HTMLElement>('.G-tF');
  if (!row) return fitToolbar(s.bar, col);
  const pr = s.pane.getBoundingClientRect();
  // Places in the pane as if it were not scrolled, nor the email still rising in (↓ / ↑, readMotion).
  const st = s.pane.scrollTop - (s.pane.firstElementChild ? shift(s.pane.firstElementChild, 'y') : 0);
  const icons = [...s.pane.querySelectorAll<HTMLElement>('[aria-label]')].filter((e) => {
    const r = e.getBoundingClientRect();
    // Not one past the pane's edge (an email wider than its pane): the actions would follow it out of sight.
    return r.width > 0 && r.top + st < pr.top + 80 && r.right > pr.right - 120 && r.right <= pr.right + 1;
  });
  // Line up the icons themselves, not their boxes: our last icon (⋮ More) ends where Gmail's last one does.
  const glyph = (e: HTMLElement) => (e.querySelector('svg, img') ?? e).getBoundingClientRect().right;
  /*
   * The email and its actions slide in 16px as it opens (splitGlide): x read
   * on them is taken where it will end. Measured mid-slide as it
   * was, the actions and the subject's wrap were off by the slide and were
   * measured again every frame of it, 6-46ms each (live 2026-12-17).
   */
  const px = shift(s.pane);
  const end = (icons.length ? Math.max(...icons.map(glyph)) : pr.right - 32) - px;
  const paneLeft = pr.left - px;
  const lead = leadAction(row);
  const ax = lead ? parseFloat(getComputedStyle(lead).translate) || 0 : 0;
  // A pane too narrow for them (the split divider dragged far right): over the list, as with rows ticked.
  // The width they need is measured while they are over the email, so the choice doesn't flip back and forth.
  if (actsNeed && end - paneLeft - PANE_PAD < actsNeed) {
    s.bar.classList.add(ACTS_LIST);
    return fitToolbar(s.bar, col);
  }
  if (s.bar.classList.contains(ACTS_LIST)) s.bar.classList.remove(ACTS_LIST);
  for (const b of col.querySelectorAll(`.${TIGHT}`)) b.classList.remove(TIGHT);
  for (const b of col.querySelectorAll(`.${DROP}`)) b.classList.remove(DROP);
  // Space after our last icon inside the row (its own margin): the row ends that much past the icon.
  const rr = row.getBoundingClientRect();
  const shown = [...row.querySelectorAll<HTMLElement>('.T-I')].filter((b) => b.offsetWidth > 0);
  const last = shown[shown.length - 1];
  const tail = last ? Math.max(0, rr.right - (last.getBoundingClientRect().right - ax)) : 0;
  setVar(s.bar, '--gb-acts-w', end + tail - rr.left);
  // The row's end is empty space (its last icon's margins). In an email with
  // no scrollbar it went 16px past Gmail's column, and the whole view got a
  // sideways scrollbar (live 2026-12-22, Q154): cut at the column's edge.
  const box = s.bar.querySelector<HTMLElement>(':scope > .aqK');
  if (box) setVar(s.bar, '--gb-acts-room', col.getBoundingClientRect().left + col.clientWidth - box.getBoundingClientRect().left);
  if (lead?.offsetWidth) {
    actsNeed = end - (lead.getBoundingClientRect().left - ax);
    if (end - paneLeft - PANE_PAD < actsNeed) {
      s.bar.classList.add(ACTS_LIST);
      return fitToolbar(s.bar, col);
    }
  }
  placeActs(s.pane, col);
  const subject = s.pane.querySelector<HTMLElement>(SUBJECT);
  const first = leadAction(row);
  if (!subject || !first) return;
  const h2 = subject.querySelector<HTMLElement>(':scope > h2.hP');
  if (!h2) return;
  // The actions' line where the toolbar has it: as laid out, their box moves with the email's scroll and the drop.
  const ar = first.getBoundingClientRect();
  const line = row.getBoundingClientRect().top + first.offsetTop - row.offsetTop + ar.height / 2;
  // The chips' line right under the subject, as Gmail lays it out (no push down).
  const chips = h2.nextElementSibling as HTMLElement | null;
  const hasChips = !!chips?.querySelector('.hN');
  const sub = h2.getBoundingClientRect().bottom + st;
  let under: number;
  // The chips end before the actions start (a long nested label in a narrow
  // pane went under the icons, QA 2026-12-17). Chips that don't all fit there
  // on one line go on their own line under the actions (Jay 2026-12-20): no
  // stack of one chip a line beside them, and no change of look when Gmail
  // moves its buttons a little after the email opens.
  let below = false;
  if (hasChips) {
    const cr = chips!.getBoundingClientRect();
    // The chips are in the pane, which may still be sliding in (px, as for the icons above).
    const room = ar.left - ax - (cr.left - px) - CHIPS_GAP;
    // A whole line, to the pane's right edge less its padding.
    const full = Math.max(CHIPS_MIN_W, paneLeft + s.pane.clientWidth - PANE_PAD - (cr.left - px + s.pane.scrollLeft));
    setVar(subject, '--gb-chips-line', full);
    const kids = [...chips!.children].filter((c) => (c as HTMLElement).offsetWidth > 0) as HTMLElement[];
    const one = kids.reduce((w, c) => {
      const cs = getComputedStyle(c);
      return w + c.getBoundingClientRect().width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
    }, 0);
    below = one > room;
    setVar(subject, '--gb-chips-w', below ? full : Math.max(CHIPS_MIN_W, room));
    const r0 = kids[0] ? kids[0].getBoundingClientRect() : cr;
    const dy = parseFloat(subject.style.getPropertyValue('--gb-chip-dy')) || 0;
    under = below ? sub + NO_CHIPS_GAP + ar.height / 2 : r0.top + st - dy + r0.height / 2;
  } else under = sub + NO_CHIPS_GAP + ar.height / 2;
  // A short subject: the chips come down to the toolbar's line. A long one: the actions go down to the chips.
  const drop = Math.max(0, Math.round(under - line));
  if (below) {
    // Moved by what is still off: the chips' margin can merge with the
    // subject's own (margin collapse), so one step may fall short.
    const want = line + drop + ar.height / 2 + CHIPS_BELOW_GAP;
    for (let i = 0; i < 2; i++) {
      const dy = parseFloat(subject.style.getPropertyValue('--gb-chip-dy')) || 0;
      const off = want - (chips!.getBoundingClientRect().top + st);
      if (Math.abs(off) < 0.5) break;
      setVar(subject, '--gb-chip-dy', Math.max(0, dy + off));
    }
  } else if (hasChips) setVar(subject, '--gb-chip-dy', Math.max(0, line - under));
  if (hasChips) lastFit = Object.fromEntries(['--gb-chips-w', '--gb-chips-line', '--gb-chip-dy'].map((n) => [n, subject.style.getPropertyValue(n)]));
  if (drop !== actsDrop) {
    actsDrop = drop;
    placeActs(s.pane, col);
  }
}

/**
 * Squeeze Gmail's email actions into the list's width (see TIGHT above).
 * Each icon has its margin on both sides, and a group's own -margin takes
 * back its first icon's left one: about 2 x icons - groups margins in all.
 * Gmail's nesting varies, so the step is measured again (a few rounds).
 */
function squeeze(bar: HTMLElement, col: HTMLElement): boolean {
  const left = bar.querySelector<HTMLElement>('.Cq');
  const row = left?.parentElement;
  if (!left || !row) return false;
  const shown = (sel: string) => [...left.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetWidth > 0);
  const icons = shown('.T-I');
  const last = icons[icons.length - 1];
  const units = 2 * icons.length - shown('.G-Ni').length;
  const gaps = shown('.G-Ni.G-aE').length;
  if (!last || units <= 0) return false;
  for (let round = 0; round < 3; round++) {
    const tight = bar.classList.contains(TIGHT);
    const m = tight ? parseFloat(bar.style.getPropertyValue('--gb-tb-m')) || 12 : 12;
    const g = tight ? parseFloat(bar.style.getPropertyValue('--gb-tb-g')) || 20 : 20;
    // The last icon and its own margin, against the row's edge: > 0 past it, < 0 room to spare.
    const over = last.getBoundingClientRect().right + m - row.getBoundingClientRect().right;
    if (over <= 0 && (over > -2 || !tight)) return false;
    // Margins first, then the gaps between groups; never wider than Gmail's own.
    const nm = Math.min(12, Math.max(4, m - over / units));
    const rest = over - (m - nm) * units;
    const ng = gaps ? Math.min(20, Math.max(4, g - rest / gaps)) : 20;
    if (nm >= 12 && ng >= 20) {
      bar.classList.remove(TIGHT);
      return false;
    }
    // Rounded down: never a fraction of a pixel too wide.
    setVar(bar, '--gb-tb-m', Math.floor(nm * 10) / 10);
    setVar(bar, '--gb-tb-g', Math.floor(ng * 10) / 10);
    if (!tight) bar.classList.add(TIGHT);
  }
  const m = parseFloat(bar.style.getPropertyValue('--gb-tb-m')) || 12;
  return last.getBoundingClientRect().right + m - row.getBoundingClientRect().right > 0.5;
}

/**
 * Squeeze, and if that is not enough leave out the least used actions
 * (DROP_ORDER). Called from the page observer, which also sees our class
 * changes: a class only changes when the result does, so it settles.
 */
function fitToolbar(bar: HTMLElement, col: HTMLElement) {
  const drops = DROP_ORDER.map((sel) => bar.querySelector<HTMLElement>(`.Cq .T-I${sel}`)).filter((b): b is HTMLElement => !!b);
  // Put the last one left out back when the spacing has room for it at the smallest margins.
  const out = drops.filter((b) => b.classList.contains(DROP));
  const back = out[out.length - 1];
  if (back && slack(bar, col) >= 20 + 2 * 4 + 2) back.classList.remove(DROP);
  if (!squeeze(bar, col)) return;
  for (const b of drops) {
    if (b.classList.contains(DROP) || b.offsetWidth === 0) continue;
    b.classList.add(DROP);
    if (!squeeze(bar, col)) return;
  }
}

/** Width the actions could still give up: free room at the row's end plus spacing above the smallest (4px). */
function slack(bar: HTMLElement, col: HTMLElement): number {
  const left = bar.querySelector<HTMLElement>('.Cq');
  const row = left?.parentElement;
  if (!left || !row) return 0;
  const shown = (sel: string) => [...left.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetWidth > 0);
  const icons = shown('.T-I');
  const last = icons[icons.length - 1];
  if (!last) return 0;
  const tight = bar.classList.contains(TIGHT);
  const m = tight ? parseFloat(bar.style.getPropertyValue('--gb-tb-m')) || 12 : 12;
  const g = tight ? parseFloat(bar.style.getPropertyValue('--gb-tb-g')) || 20 : 20;
  const room = row.getBoundingClientRect().right - (last.getBoundingClientRect().right + m);
  const units = 2 * icons.length - shown('.G-Ni').length;
  return room + (m - 4) * units + (g - 4) * shown('.G-Ni.G-aE').length;
}

function watch(l: HTMLElement | null, pane: HTMLElement | null = null) {
  if (l === list && pane === watchedPane) return;
  ro?.disconnect();
  mo?.disconnect();
  list = l;
  watchedPane = pane;
  if (!l) return;
  // Only the list: our header and the toolbar are sized from it (watching
  // them too would resize what is being watched in the same frame).
  ro ??= new ResizeObserver(() => measure());
  ro.observe(l);
  // and the email's pane: its room changes when its scrollbar comes or goes (see inputs).
  if (pane) ro.observe(pane);
  // The next email (↓, a click on another row) is measured as Gmail puts it in, before it is painted.
  mo ??= new MutationObserver(nextEmail);
  if (pane) mo.observe(pane, { childList: true, subtree: true });
}

/**
 * Another email in the pane. Its chips had no width from us until the measure
 * ~30ms later: stacked one a line, then a jump (live 2026-12-23). They start
 * as the email before had them (Gmail may not show its actions yet, and then
 * there is nothing to measure against), and are measured at once.
 */
function nextEmail() {
  if (!on || !watchedPane) return;
  const subject = watchedPane.querySelector<HTMLElement>(SUBJECT);
  if (!subject || subject === lastSubject || subject === seeded) return;
  seeded = subject;
  for (const [n, v] of Object.entries(lastFit)) if (!subject.style.getPropertyValue(n)) subject.style.setProperty(n, v);
  measure();
}
let seeded: Element | null = null;
/** What the last measured email with chips got (see actsOverEmail). */
let lastFit: Record<string, string> = {};

function stopMotion() {
  for (const a of running) a.cancel();
  running = [];
  flipObs?.disconnect();
  flipObs = null;
}

let reading = false;

/**
 * Turn the layout on or off to match the page. Call after the empty-pane
 * class is set (same task), with whether an email is open (or held through
 * Gmail's switch to the next one), and with nothing when the bundle class
 * changes. Only while reading: with the empty pane left on screen (a
 * setting), Gmail's pager and split toggle stay until an email opens.
 */
export function syncReadTop(open = reading) {
  reading = open;
  ensureStyle();
  const s = split();
  const want = open && document.body.classList.contains(IN_BUNDLE) && !!s && paneBeside(s);
  if (want === on && (!want || (s!.list === list && s!.pane === watchedPane))) {
    if (on) measureSoon();
    return;
  }
  stopMotion();
  const slot = slotEl();
  const bar = s?.bar ?? toolbarAnchor();
  const right = bar?.querySelector<HTMLElement>(RIGHT) ?? null;
  const icons = acts(slot);
  const base = slot ?? bar;
  // Where the icons sat, from the header's left edge (transforms on Gmail's column move both).
  const iconsFrom = icons && base ? icons.getBoundingClientRect().left - base.getBoundingClientRect().left : null;
  const moving = !reduced();
  if (want && s) {
    const col = s.bar.parentElement as HTMLElement;
    // All reads first, then the writes: a read after a write restyles what it touched (the whole page for the body's class).
    // The toolbar's right group where it is now, before the layout changes.
    const rr = right && right.offsetParent ? right.getBoundingClientRect() : null;
    const b = rr ? s.bar.getBoundingClientRect() : null;
    const top = topHeight(s, slot);
    const lw = s.list.offsetWidth;
    if (column && column !== col) clearVars(column);
    column = col;
    const was = on;
    setVar(col, '--gb-read-h', top);
    setListW(s.bar, slot, lw);
    on = true;
    watch(s.list, s.pane);
    document.body.classList.add(READ_TOP);
    // Not now: the panel folds to its rail later in this task and the widths change again.
    lastKey = '';
    measureSoon();
    if (moving && !was && right && rr && b) {
      // Where it was, as it was.
      const there = { visibility: 'visible', left: `${rr.left - b.left}px`, top: `${rr.top - b.top}px`, maxWidth: 'none', maxHeight: 'none', overflow: 'visible' };
      running.push(right.animate([{ ...there, opacity: 1 }, { ...there, opacity: 0 }], { duration: 120, easing: 'ease' }));
    }
  } else {
    on = false;
    watch(null);
    document.body.classList.remove(READ_TOP);
    if (column) clearVars(column);
    column = null;
    const back = bar?.querySelector<HTMLElement>(RIGHT);
    if (moving && back) running.push(back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, easing: 'ease', fill: 'backwards' }));
  }
  nudgeGmailLayout();
  if (moving && icons && iconsFrom !== null) slideIcons(icons, iconsFrom);
}

/**
 * The icons ride the list's edge: they start where they were and slide to
 * where the new layout puts them. Started at the end of this task (the panel
 * folds to its rail after this and the list widens again), so the frame that
 * shows the new layout already has them where they were; checked again
 * after that frame's layout, before it paints (a ResizeObserver's first
 * callback), in case something moved them later.
 */
function slideIcons(icons: HTMLElement, from: number) {
  let slide: Animation | null = null;
  let to: number | null = null;
  const go = () => {
    const b = slotEl() ?? toolbarAnchor();
    if (!b || !icons.isConnected) return;
    const at = icons.getBoundingClientRect().left - b.getBoundingClientRect().left - (slide ? shift(icons) : 0);
    if (to !== null && Math.abs(at - to) < 1) return;
    to = at;
    slide?.cancel();
    slide = null;
    const dx = from - at;
    if (Math.abs(dx) < 1) return;
    slide = icons.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 200, easing: EASE });
    running.push(slide);
  };
  // After the rest of this task (the panel's fold, Gmail's resize), still before any paint.
  queueMicrotask(() => {
    measure();
    go();
  });
  const once = new ResizeObserver(() => {
    once.disconnect();
    if (flipObs === once) flipObs = null;
    measure();
    go();
  });
  flipObs = once;
  once.observe(icons);
}

/** The x (or y) of an element's running transform. */
function shift(el: Element, axis: 'x' | 'y' = 'x'): number {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return 0;
  const m = new DOMMatrixReadOnly(t);
  return axis === 'x' ? m.m41 : m.m42;
}

function clearVars(el: HTMLElement) {
  // On the column, and (see setVar's callers) on our header's slot, Gmail's toolbar and the email's subject block.
  const slot = document.querySelector<HTMLElement>(SLOT);
  for (const x of new Set([el, ...(slot ? [slot] : []), ...el.querySelectorAll<HTMLElement>(`.G-atb, ${SPLIT_PANE} ${SUBJECT}`)])) {
    for (const n of ['--gb-read-h', '--gb-list-w', '--gb-tb-m', '--gb-tb-g', '--gb-acts-w', '--gb-acts-room', '--gb-acts-y', '--gb-acts-clip', '--gb-chip-dy', '--gb-chips-w', '--gb-chips-line']) x.style.removeProperty(n);
  }
  for (const b of el.querySelectorAll(`.${TIGHT}`)) b.classList.remove(TIGHT);
  for (const b of el.querySelectorAll(`.${DROP}`)) b.classList.remove(DROP);
  for (const b of el.querySelectorAll(`.${ACTS_LIST}`)) b.classList.remove(ACTS_LIST);
}

/** Bundles off: back to Gmail's own layout. */
export function removeReadTop() {
  stopMotion();
  on = false;
  reading = false;
  watch(null);
  ro?.disconnect();
  ro = null;
  mo?.disconnect();
  mo = null;
  lastFit = {};
  document.body.classList.remove(READ_TOP);
  if (column) clearVars(column);
  column = null;
  document.getElementById(STYLE_ID)?.remove();
}
