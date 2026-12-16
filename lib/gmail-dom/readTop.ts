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
 * Motion: Gmail's toolbar items right of the list (Showing most recent,
 * pager, split toggle, input tools) dissolve where they were (120ms) on open
 * and fade back (200ms) on close; our header's icons ride the list's right
 * edge (200ms).
 */
import { IN_BUNDLE, toolbarAnchor } from './skin';
import { PANE_EMPTY_CLASS, SPLIT_PANE } from './reader';
import { nudgeGmailLayout } from './layout';

export const READ_TOP = 'gb-read-top';
const SLOT = '.gmail-bundles-header-slot';
/** Gmail's toolbar group right of its actions (live 2026-12-16: float right in `.nH.aqK`). */
const RIGHT = '.Cr.aqJ';
const EASE = 'cubic-bezier(.2,0,0,1)';
const STYLE_ID = 'gmail-bundles-read-top';
const TIGHT = 'gb-tb-tight';

const B = `body.${IN_BUNDLE}.${READ_TOP} div[role="main"]`;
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
${B} .G-atb.${TIGHT} .Cq .T-I { margin-left: var(--gb-tb-m, 12px) !important; margin-right: var(--gb-tb-m, 12px) !important; }
/* Out of the toolbar's flow, where it was (so it can dissolve there), and gone.
   Not !important: the dissolve shows it for its 120ms. */
${B} .G-atb ${RIGHT} { position: absolute; left: var(--gb-tb-rx, 0px); top: var(--gb-tb-ry, 0px); visibility: hidden; pointer-events: none; }
`;

let on = false;
let column: HTMLElement | null = null;
let list: HTMLElement | null = null;
let ro: ResizeObserver | null = null;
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

function setVar(el: HTMLElement, name: string, px: number) {
  const v = `${Math.round(px * 100) / 100}px`;
  if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v);
}

/** Keep the header and toolbar as wide as the list column, and the split row's pull as tall as them. */
function measure() {
  if (!on || !column || !list?.isConnected) return;
  const s = split();
  if (!s || s.list !== list) return;
  setVar(column, '--gb-list-w', list.offsetWidth);
  fitToolbar(s.bar, column);
  const h = topHeight(s, slotEl());
  if (column.style.getPropertyValue('--gb-read-h') !== `${h}px`) {
    setVar(column, '--gb-read-h', h);
    nudgeGmailLayout();
  }
}

/**
 * Squeeze Gmail's email actions into the list's width (see TIGHT above).
 * Each icon has its margin on both sides, and a group's own -margin takes
 * back its first icon's left one: about 2 x icons - groups margins in all.
 * Gmail's nesting varies, so the step is measured again (a few rounds).
 */
function fitToolbar(bar: HTMLElement, col: HTMLElement) {
  const left = bar.querySelector<HTMLElement>('.Cq');
  const row = left?.parentElement;
  if (!left || !row) return;
  const shown = (sel: string) => [...left.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetWidth > 0);
  const icons = shown('.T-I');
  const last = icons[icons.length - 1];
  const units = 2 * icons.length - shown('.G-Ni').length;
  const gaps = shown('.G-Ni.G-aE').length;
  if (!last || units <= 0) return;
  for (let round = 0; round < 3; round++) {
    const tight = bar.classList.contains(TIGHT);
    const m = tight ? parseFloat(col.style.getPropertyValue('--gb-tb-m')) || 12 : 12;
    const g = tight ? parseFloat(col.style.getPropertyValue('--gb-tb-g')) || 20 : 20;
    // The last icon and its own margin, against the row's edge: > 0 past it, < 0 room to spare.
    const over = last.getBoundingClientRect().right + m - row.getBoundingClientRect().right;
    if (over <= 0 && (over > -2 || !tight)) return;
    // Margins first, then the gaps between groups; never wider than Gmail's own.
    const nm = Math.min(12, Math.max(4, m - over / units));
    const rest = over - (m - nm) * units;
    const ng = gaps ? Math.min(20, Math.max(4, g - rest / gaps)) : 20;
    if (nm >= 12 && ng >= 20) {
      bar.classList.remove(TIGHT);
      return;
    }
    // Rounded down: never a fraction of a pixel too wide.
    setVar(col, '--gb-tb-m', Math.floor(nm * 10) / 10);
    setVar(col, '--gb-tb-g', Math.floor(ng * 10) / 10);
    if (!tight) bar.classList.add(TIGHT);
  }
}

function watch(l: HTMLElement | null) {
  if (l === list) return;
  ro?.disconnect();
  list = l;
  if (!l) return;
  // Only the list: our header and the toolbar are sized from it (watching
  // them too would resize what is being watched in the same frame).
  ro ??= new ResizeObserver(() => measure());
  ro.observe(l);
}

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
  if (want === on && (!want || s!.list === list)) {
    if (on) measure();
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
    if (column && column !== col) clearVars(column);
    column = col;
    const was = on;
    // Measured before the layout changes: the toolbar's right group where it is now.
    if (right && right.offsetParent) {
      const r = right.getBoundingClientRect();
      const b = s.bar.getBoundingClientRect();
      setVar(col, '--gb-tb-rx', r.left - b.left);
      setVar(col, '--gb-tb-ry', r.top - b.top);
    }
    setVar(col, '--gb-read-h', topHeight(s, slot));
    setVar(col, '--gb-list-w', s.list.offsetWidth);
    on = true;
    watch(s.list);
    document.body.classList.add(READ_TOP);
    fitToolbar(s.bar, col);
    if (moving && !was && right && right.offsetParent) {
      running.push(right.animate([{ visibility: 'visible', opacity: 1 }, { visibility: 'visible', opacity: 0 }], { duration: 120, easing: 'ease' }));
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

/** The x of an element's running transform. */
function shift(el: HTMLElement): number {
  const t = getComputedStyle(el).transform;
  return t && t !== 'none' ? new DOMMatrixReadOnly(t).m41 : 0;
}

function clearVars(el: HTMLElement) {
  for (const n of ['--gb-read-h', '--gb-list-w', '--gb-tb-rx', '--gb-tb-ry', '--gb-tb-m', '--gb-tb-g']) el.style.removeProperty(n);
  for (const b of el.querySelectorAll(`.${TIGHT}`)) b.classList.remove(TIGHT);
}

/** Bundles off: back to Gmail's own layout. */
export function removeReadTop() {
  stopMotion();
  on = false;
  reading = false;
  watch(null);
  ro?.disconnect();
  ro = null;
  document.body.classList.remove(READ_TOP);
  if (column) clearVars(column);
  column = null;
  document.getElementById(STYLE_ID)?.remove();
}
