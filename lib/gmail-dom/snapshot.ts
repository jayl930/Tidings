/*
 * Snapshot rows. Gmail takes 0.5 to 1.3s to load a
 * bundle's search and doesn't cache searches, so the list sat blank on
 * every switch. We already read every inbox row, so keep a copy of Gmail's
 * own row markup and show the next bundle's rows at once, over the empty
 * list. When Gmail's real rows arrive, the copy goes in the same frame.
 *
 * The copy is a picture: no clicks (pointer-events none), and the keys that
 * act on the list are held and replayed once the real rows are there.
 */
import { cursorTo } from './cursor';
import { HOME_KEY, NO_LABEL_KEY } from '../bundles/group';
import { homeSectionsOn, installHomeStyle } from '../home/view';
import { activeKey, allKey, inboxRows, scanning, settings } from '../state';
import { visibleRows } from './selectors';
import { keepThemeVars } from './themeVars';
import { dbg } from '../debug';
import { columnGlide, columnPlace, rideGlide } from './splitGlide';
import { afterGlide, glideAfter, glideOn, laidOut } from './rowGlide';
import { chipLook, putChipOn, takeChipOff, type ChipLook } from './rowChips';
import { signal } from '@preact/signals';
import { droppedRow } from './watch';

/** Clones by thread id. Search views win over the inbox: their chips match what the bundle shows. */
const fromSearch = new Map<string, HTMLElement>();
const fromInbox = new Map<string, HTMLElement>();
/**
 * Copies saved on this computer from an earlier visit (Jay's pick A,
 * 2026-12-18). After a reload on a bundle or Home (a tab restored, F5),
 * Gmail never draws the inbox, so no bundle had a copy and each one's first
 * visit sat blank 0.9 to 1.3s (live, QA Q14). Used only when nothing newer is
 * there; Gmail's own rows replace them as usual.
 */
const fromSaved = new Map<string, HTMLElement>();
/** Bumped when copies were taken, so they can be saved a moment later. */
export const rowCopiesTaken = signal(0);
/** Saved copies: at most this many, newest inbox mail first. */
const SAVE_MAX = 150;
/** Home as sections: its rows carry card classes and places, so they're kept apart. */
const fromHome = new Map<string, HTMLElement>();
/** Ids in the order a view (list hash) last showed them. */
const viewIds = new Map<string, string[]>();
/** Gmail and searchHash can spell one search differently (%20 or +, what is escaped): one key for both. */
function vkey(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/\+/g, ' '));
  } catch {
    return hash;
  }
}
/**
 * Where a bundle's list sits, and the ancestor chain its rows' styles hang on.
 * mainLeft: where Gmail's list column started when the frame was taken. Both
 * this and left are the places at rest: a frame taken while the column slid
 * back after an email closed is no other than one taken after.
 * classes: the boxes' classes then: Gmail sets some on the list later (its
 * rows wrap to two lines beside an open email, .ae4.Zs) and a copy of the
 * full list took them (Q90).
 */
type Frame = { left: number; top: number; width: number; chain: HTMLElement[]; mainLeft?: number; classes?: string[] };
/** Where our views' list sits (a bundle, its View all, Home), and where Gmail's own lists do. */
let ourFrame: Frame | null = null;
/**
 * Where Gmail's list last ended (fixed coordinates): a copy's bottom while
 * Gmail has no list on screen. Kept from every list read, not only from a
 * copy shown: the first bundle click after a page load had none (Q85 live).
 */
let mainBottom = 0;
/*
 * Where the list ends in Gmail's main column. In Gmail's Horizontal split the
 * open email stands below the list, inside the same column: a copy down to the
 * column's bottom ran its rows over the email for all of Undo while reading
 * (e then z, live 2026-12-20, Q104). The list's own scroller ends above it.
 */
let lastScroller: HTMLElement | null = null;
function listBottomIn(main: Element): number {
  const mb = main.getBoundingClientRect().bottom;
  const found = listScroller();
  if (found && main.contains(found)) lastScroller = found;
  const sc = lastScroller?.isConnected && main.contains(lastScroller) ? lastScroller : null;
  const b = sc?.getBoundingClientRect();
  return b && b.height > 0 && b.bottom < mb - 1 ? b.bottom : mb;
}
/** Where Gmail's list column starts on screen (fixed), beside an open email too: at rest, and how far off that a motion has it now. */
let mainAt: { rest: number; shift: number } | null = null;
/** From the panel's edge to there. */
let mainGap = 0;
/*
 * By the panel's edge while Gmail has its main area out of the page (it swaps
 * its view as a bundle is picked with an email open). The place last read was
 * the one beside the folded panel, or one midway in its unfolding: the copy
 * stood there, over the panel's bundles, up to 200px (Jay 2026-12-23).
 */
function readMainAt(main = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)')) {
  const c = columnPlace();
  const r = main?.getBoundingClientRect();
  if (r && r.height > 0) {
    const shift = c?.shift ?? 0;
    mainAt = { rest: r.left - shift, shift };
    if (c) mainGap = mainAt.rest - c.rest;
  } else if (c) mainAt = { rest: c.rest + mainGap, shift: c.shift };
  return mainAt;
}

/** Note where Gmail's list column is now (each page read). */
export function noteMainBox() {
  const m = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
  const r = m?.getBoundingClientRect();
  if (!r || r.height <= 0) return;
  readMainAt(m!);
  mainBottom = listBottomIn(m!);
}

/*
 * The copy stands where Gmail's list column is now, not where it was when the
 * copy was taken: a bundle clicked on the folded panel beside an open email
 * unfolds the panel, and Gmail's new list slides right with it (~150ms). The
 * copy stood at the end spot from the first frame, with the header and
 * toolbar sliding in left of its rows (live 2026-12-19, Q87).
 */
function followMain(root: HTMLElement, frame: Frame) {
  /*
   * While the panel folds or unfolds the column moves on its own, and the copy
   * with it by the same motion. Moved here frame by frame it stood still in
   * between whenever Gmail had the page to itself (Q283).
   */
  let along: Animation | null = null;
  const put = (first?: boolean) => {
    const glide = columnGlide();
    if (!along || along !== glide) {
      // The first step on the place showSnapshot just read: no second layout (Q199).
      const at = first === true ? mainAt : readMainAt();
      const move = (el: HTMLElement, from: number | undefined) => {
        const dx = from === undefined || at === null ? 0 : Math.round(at.rest - from);
        const t = dx ? `${dx}px 0` : '';
        if (el.style.translate !== t) el.style.translate = t;
      };
      move(root, frame.mainLeft);
      if (bar) move(bar, barFrom);
      along = glide;
      if (glide) for (const el of bar ? [root, bar] : [root]) rideGlide(el, glide);
    }
  };
  const step = () => {
    if (overlay !== root) return;
    put();
    requestAnimationFrame(step);
  };
  followNow = () => {
    if (overlay === root) put();
  };
  put(true);
  requestAnimationFrame(step);
}
let followNow: (() => void) | null = null;
/** The panel just took another width: the copy goes along in this same frame, its own step in it may be over. */
export function snapshotFollows() {
  followNow?.();
}
let gmailFrame: Frame | null = null;
/*
 * Gmail's toolbar above the list (select, refresh, sort, pager) is empty
 * until the search loads too (~0.5s). Keep a copy of it,
 * taken while nothing was ticked, and where it sat.
 */
let toolbar: { el: HTMLElement; mainClass: string; mainLeft: number; left: number; top: number; width: number; height: number } | null = null;

// As many rows as Gmail's list page holds (100 at most). At 50, Undo in a
// longer bundle scrolled to its bottom showed blank rows where the row came
// back, for the whole search (live 2026-12-21, Q114).
const MAX_ROWS = 100;
/** Gmail's toolbar button states: hover, focus, pressed (verified live 2026-12-13). */
const TOOLBAR_STATES = ['T-I-JW', 'T-I-JO', 'T-I-Zf-aw2'];
const STYLE_ID = 'gmail-bundles-snap-style';

export const rowId = (r: Element) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? r.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ?? null;

/** A copy of a Gmail row without ids, selection, cursor or hover. */
export function cloneRow(row: HTMLElement): HTMLElement {
  const c = row.cloneNode(true) as HTMLElement;
  // Selection, cursor and hover are state of the moment, not of the row.
  c.classList.remove('x7', 'btb', 'aqw', 'gb-cursor');
  c.removeAttribute('data-gb-out');
  c.removeAttribute('data-gb-under');
  // Our not-ticked look (quietTick) draws its checkbox from an inline value
  // the copy drops: the copy is unticked already (live 2026-12-20, Q92: an empty box).
  c.removeAttribute('data-gb-keep');
  c.removeAttribute('style');
  // A Home row keeps its section place (flex order) and heading positions.
  if (row.classList.contains('gbh-row')) for (const p of ['order', '--gbh-tl', '--gbh-cl']) {
    const v = row.style.getPropertyValue(p);
    if (v) c.style.setProperty(p, v);
  }
  for (const el of [c, ...c.querySelectorAll<HTMLElement>('*')]) {
    el.removeAttribute('id'); // Gmail looks things up by id: never duplicate one
    el.removeAttribute('tabindex');
    if (el.getAttribute('aria-checked') === 'true') el.setAttribute('aria-checked', 'false');
    // Gmail draws a ticked checkbox by this class, not by aria-checked (verified live 2026-12-20, Q92).
    if (el.getAttribute('role') === 'checkbox') el.classList.remove('T-Jo-Jp');
  }
  return c;
}

/*
 * Labels the user just put on or took off, by conversation. Gmail's own rows
 * show it a moment later, or never where it keeps an old row in the page: a
 * copy taken meanwhile gets the change too.
 */
const RELABEL_MS = 30_000;
const relabelled = new Map<string, Map<string, { on: boolean; at: number }>>();
/** Chips taken off: how they looked, for an Undo. */
const chipLooks = new Map<string, ChipLook>();
function lookOf(label: string): ChipLook | undefined {
  for (const from of [fromSearch, fromInbox, fromHome, fromSaved, fromSavedHome]) for (const c of from.values()) {
    const look = chipLook(c, label);
    if (look) return look;
  }
  return chipLooks.get(label);
}
function setChip(row: HTMLElement, label: string, on: boolean, look = on ? lookOf(label) : undefined) {
  if (!on) {
    const was = chipLook(row, label);
    if (!was) return;
    chipLooks.set(label, was);
    takeChipOff(row, label);
  } else if (look) putChipOn(row, label, look); // a label seen on no row yet: its chip comes with Gmail's rows
}
/** A label put on or taken off: on every copy of these conversations, and on the one on screen. */
export function relabelCopies(ids: string[], label: string, on: boolean) {
  const look = on ? lookOf(label) : undefined;
  for (const id of new Set(ids)) {
    const list = relabelled.get(id) ?? new Map<string, { on: boolean; at: number }>();
    relabelled.set(id, list.set(label, { on, at: Date.now() }));
    for (const from of [fromSearch, fromInbox, fromHome, fromSaved, fromSavedHome]) {
      const c = from.get(id);
      if (c) setChip(c, label, on, look);
    }
    for (const r of overlay?.querySelectorAll<HTMLElement>('tr.zA') ?? []) if (rowId(r) === id) setChip(r, label, on, look);
  }
  rowCopiesTaken.value++;
}
function copyOf(row: HTMLElement, id: string): HTMLElement {
  const c = cloneRow(row);
  for (const [label, { on, at }] of relabelled.get(id) ?? []) if (Date.now() - at < RELABEL_MS) setChip(c, label, on);
  return c;
}

/** Let the rows of an archive or refresh rise in, rather than just appear. */
export function riseSnapshot() {
  overlay?.classList.add('rise');
}
/** Its rows stand still again: they leave now (bundleArchive.ts). */
export function settleSnapshot() {
  overlay?.classList.remove('rise');
}

/**
 * Where the copy goes: the outermost container's left and width (the
 * table's own margins then fall where Gmail's do), the table's top.
 */
function boxOf(table: Element, outer: Element) {
  const t = table.getBoundingClientRect();
  const o = outer.getBoundingClientRect();
  const mt = parseFloat(getComputedStyle(table).marginTop) || 0;
  return { left: o.left, top: t.top - mt, width: o.width };
}

/**
 * Remember what a list shows now. `hash` is the list it belongs to; `search`
 * for a search. `ours`: one of our views (a bundle, its View all, Home), whose
 * place on the page the snapshot takes. Gmail's own search page puts its list
 * 2px lower: taken from there, the rows came back 2px low and jumped up when
 * the real ones swapped in (QA 2026-12-13).
 */
export function capture(hash: string, search: boolean, ours = true): string[] | undefined {
  const rows = visibleRows();
  if (!rows.length) return;
  const ids: string[] = [];
  const into = rows.some((r) => r.classList.contains('gbh-row')) ? fromHome : search ? fromSearch : fromInbox;
  for (const r of rows) {
    const id = rowId(r);
    if (!id) continue;
    ids.push(id);
    into.set(id, copyOf(r, id));
  }
  viewIds.set(vkey(hash), ids);
  if (search) captureFrame(rows, ours);
  if (into === fromHome) homeHash = vkey(hash);
  rowCopiesTaken.value++;
  return ids;
}

function chainOf(rows: HTMLElement[]) {
  const table = rows[0]!.closest('table');
  const main = rows[0]!.closest<HTMLElement>('div[role="main"]');
  if (!table || !main) return null;
  const chain: HTMLElement[] = [];
  for (let el: HTMLElement | null = table; el && el !== main; el = el.parentElement) chain.unshift(el);
  const at = readMainAt(main)!;
  const box = boxOf(table, chain[0]!);
  return { main, chain, box: { ...box, left: box.left - at.shift, mainLeft: at.rest, classes: chain.map((el) => el.className) } };
}

/**
 * The next snapshot stands where the list is now and looks like its rows: the
 * narrow list beside an open email in the right split. The usual frame is the
 * full-width list's, and the copy came up 1128px wide in one-line rows over
 * the email for the whole search (Undo after e on an open email, QA 2026-12-17).
 * The rows on screen are copied again in this look; a row not on screen (the
 * one coming back) takes the look's row classes, those every row here has.
 */
let frameOnce: { frame: Frame; look: string[]; widths: number[]; at: number } | null = null;
export function snapshotHereOnce() {
  const rows = visibleRows();
  const c = rows.length ? chainOf(rows) : null;
  if (!c) return;
  for (const r of rows) {
    const id = rowId(r);
    if (id) fromSearch.set(id, copyOf(r, id));
  }
  const state = new Set(['zE', 'yO', 'x7', 'btb', 'aqw', 'gb-cursor']);
  const look = [...rows[0]!.classList].filter((k) => !state.has(k) && rows.every((r) => r.classList.contains(k)));
  // The outer containers hold the email too: the copy is as wide as the
  // list's own column, each container keeps its width (the split's divider
  // sets them inline, and a copy drops inline styles).
  const pane = c.chain.findIndex((el) => !el.querySelector('.Nu.S3'));
  const width = pane < 0 ? c.box.width : c.chain[pane]!.getBoundingClientRect().width;
  const widths = c.chain.map((el) => el.getBoundingClientRect().width);
  frameOnce = { frame: { ...c.box, width, chain: c.chain }, look, widths, at: Date.now() };
}

function captureFrame(rows: HTMLElement[], ours: boolean) {
  {
    const c = chainOf(rows);
    if (!c) return;
    const { main, chain, box } = c;
    mainBottom = listBottomIn(main);
    if (box.top >= main.getBoundingClientRect().top) {
      if (ours || !ourFrame) ourFrame = { ...box, chain };
      if (!ours) gmailFrame = { ...box, chain };
    }
    const tm = [...main.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => e.getBoundingClientRect().height > 0);
    const ticked = rows.some((r) => r.querySelector('[role="checkbox"][aria-checked="true"]'));
    if (tm && !ticked) {
      const r = tm.getBoundingClientRect();
      const el = tm.cloneNode(true) as HTMLElement;
      for (const x of [el, ...el.querySelectorAll<HTMLElement>('*')]) {
        x.removeAttribute('id');
        x.removeAttribute('gh');
        x.removeAttribute('tabindex');
        // A button's hover, focus and pressed look is of the moment: Refresh
        // copies the toolbar as its button is clicked, and the copy kept the
        // grey hover circle, cut flat at the copy's top edge (QA 2026-12-13).
        x.classList.remove(...TOOLBAR_STATES);
      }
      // The box includes the toolbar's margins (16px on the right), or its right side lands 16px short.
      const cs = getComputedStyle(tm);
      const m = (v: string) => parseFloat(v) || 0;
      toolbar = {
        el,
        mainClass: main.className,
        mainLeft: box.mainLeft,
        left: r.left - m(cs.marginLeft) - mainAt!.shift,
        top: r.top - m(cs.marginTop),
        width: r.width + m(cs.marginLeft) + m(cs.marginRight),
        height: r.height + m(cs.marginTop) + m(cs.marginBottom),
      };
    }
  }
}

const lastCapture = new Map<string, number>();
/** Rows change often (read state, new mail): take a copy of a view at most once a second. */
export function captureSoon(hash: string, search: boolean, ours = true) {
  if (Date.now() - (lastCapture.get(hash) ?? 0) < 1000) return;
  lastCapture.set(hash, Date.now());
  capture(hash, search, ours);
}

/** Thread ids the bundle should show, newest first, from what we know now. */
/**
 * Mail that came in since the inbox was last on screen has no clone yet, but
 * Gmail keeps the inbox's rows in the page (hidden) while a search shows.
 */
function fromPage(id: string): HTMLElement | undefined {
  for (const r of document.querySelectorAll<HTMLElement>('div[role="main"]:not(#gb-snap) tr.zA')) {
    if (rowId(r) !== id || r.classList.contains('gbh-row')) continue;
    const c = copyOf(r, id);
    fromInbox.set(id, c);
    return c;
  }
  return undefined;
}

/** Newest first, by the full date in each row's date cell; as given if any date won't parse. */
function byDate(rows: HTMLElement[]): HTMLElement[] {
  const at = rows.map((r) => Date.parse([...r.querySelectorAll<HTMLElement>('td.xW span[title]')][0]?.title ?? ''));
  if (at.some((t) => Number.isNaN(t))) return rows;
  return rows.map((r, i) => ({ r, t: at[i]!, i })).sort((a, b) => b.t - a.t || a.i - b.i).map((x) => x.r);
}

/** The conversations a list showed last time it was on screen, if it was. */
export function shownIds(hash: string): string[] | undefined {
  return viewIds.get(vkey(hash));
}

function idsFor(key: string, hash: string): string[] {
  const inbox = inboxRows.peek();
  const s = settings.peek();
  if (key.startsWith('label:')) {
    const label = key.slice('label:'.length);
    const parent = s.nested === 'parent';
    return inbox.filter((r) => r.id && r.labels.some((l) => l === label || (parent && l.startsWith(label + '/')))).map((r) => r.id!);
  }
  if (key === NO_LABEL_KEY) {
    return inbox.filter((r) => r.id && !r.labels.some((l) => !s.hidden.includes(l))).map((r) => r.id!);
  }
  // Home searches beyond the inbox: only what the view showed last time.
  return viewIds.get(vkey(hash)) ?? [];
}

let overlay: HTMLElement | null = null;
let bar: HTMLElement | null = null;
/** Where the list column started when the toolbar copy up was taken: at times another moment than the rows' frame. */
let barFrom: number | undefined;

/** The toolbar copy, its pager saying what the snapshot shows ("1–3 of 3"). */
function toolbarCopy(n: number, total: number): HTMLElement | null {
  if (!toolbar) return null;
  const root = document.createElement('div');
  root.id = 'gb-snap-tb';
  root.className = toolbar.mainClass;
  root.setAttribute('role', 'main'); // Gmail's and our toolbar styles hang off it, as for the rows
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  Object.assign(root.style, { left: `${toolbar.left}px`, top: `${toolbar.top}px`, width: `${toolbar.width}px`, height: `${toolbar.height}px` });
  const el = toolbar.el.cloneNode(true) as HTMLElement;
  const ts = [...el.querySelectorAll('.Dj .ts')];
  if (ts.length === 3 && n > 0) {
    ts[0]!.textContent = '1';
    ts[1]!.textContent = String(n);
    ts[2]!.textContent = String(total);
  } else el.querySelector<HTMLElement>('.Dj')?.style.setProperty('visibility', 'hidden');
  root.append(el);
  keepThemeVars(root);
  return root;
}
/*
 * Refresh while reading in the right split: the email's actions (Archive,
 * Delete, Labels...) sit in Gmail's list toolbar, laid over the email by our
 * reading layout (lib/gmail-dom/readTop). The saved toolbar copy is cut at
 * the list's edge and has none of that: the actions and Refresh itself were
 * gone for the whole read (~3.5s, QA Q77, live 2026-12-19). This copy is of
 * the toolbar as it is now, each part keeping the look it has on screen
 * (our layout's rules hang off the page's state, which the read changes).
 */
const LOOK = ['display', 'position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'min-width', 'max-width',
  'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'padding-left', 'padding-right', 'transform', 'order',
  'clip-path', 'visibility', 'opacity', 'overflow', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items'];
function liveToolbarCopy(): HTMLElement | null {
  const main = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
  const tm = main && [...main.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => e.getBoundingClientRect().height > 0);
  if (!main || !tm) return null;
  const r = tm.getBoundingClientRect();
  const cs = getComputedStyle(tm);
  const m = (v: string) => parseFloat(v) || 0;
  const el = tm.cloneNode(true) as HTMLElement;
  const real = [tm, ...tm.querySelectorAll<HTMLElement>('*')];
  const copy = [el, ...el.querySelectorAll<HTMLElement>('*')];
  if (real.length !== copy.length) return null;
  const looks = real.map((x) => {
    const c = getComputedStyle(x);
    return LOOK.map((p) => [p, c.getPropertyValue(p)] as const);
  });
  copy.forEach((x, i) => {
    x.removeAttribute('id');
    x.removeAttribute('gh');
    x.removeAttribute('tabindex');
    x.classList.remove(...TOOLBAR_STATES);
    for (const [p, v] of looks[i]!) x.style.setProperty(p, v, 'important');
  });
  // Its own margins are in the box below.
  for (const p of ['margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'left', 'top', 'right', 'bottom', 'transform']) el.style.removeProperty(p);
  el.style.setProperty('position', 'relative', 'important');
  const root = document.createElement('div');
  root.id = 'gb-snap-tb';
  root.className = main.className;
  root.setAttribute('role', 'main'); // Gmail's colours and fonts hang off it
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  Object.assign(root.style, {
    left: `${r.left - m(cs.marginLeft) - (readMainAt(main)?.shift ?? 0)}px`,
    top: `${r.top - m(cs.marginTop)}px`,
    width: `${r.width + m(cs.marginLeft) + m(cs.marginRight)}px`,
    height: `${r.height + m(cs.marginTop) + m(cs.marginBottom)}px`,
  });
  root.style.setProperty('overflow', 'visible', 'important');
  el.style.setProperty('margin', `${m(cs.marginTop)}px ${m(cs.marginRight)}px ${m(cs.marginBottom)}px ${m(cs.marginLeft)}px`, 'important');
  root.append(el);
  keepThemeVars(root, main);
  return root;
}

/** The toolbar's stand-in while we tick a row for Gmail (lib/gmail-dom/quietTick). */
export const COVER_ID = 'gb-lp-tb';
/** Fired on document when a toolbar copy goes up. */
export const TOOLBAR_COVER_EVENT = 'gb-toolbar-cover';
/** A copy covers Gmail's list toolbar now (rows ticked for e/d or the label picker). */
export function toolbarCovered(): boolean {
  return !!document.getElementById(COVER_ID);
}
const COVER = 'gb-tb-cover';
let covers = 0;
/**
 * Hold Gmail's list toolbar's look while a row is ticked only for Gmail's
 * sake: a copy of it, as it is now, sits over it, and Gmail's (which swaps to
 * its bulk actions, Labels pressed) is hidden under it. Returns the undo.
 * Nothing is covered when a row was already ticked (the user's own selection).
 */
export function coverToolbar(): () => void {
  const main = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
  const tm = main && [...main.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => e.getBoundingClientRect().height > 0);
  if (!main || !tm || document.getElementById(COVER_ID) || main.querySelector('tr.zA [role="checkbox"][aria-checked="true"]')) return () => {};
  const el = tm.cloneNode(true) as HTMLElement;
  for (const x of [el, ...el.querySelectorAll<HTMLElement>('*')]) {
    x.removeAttribute('id');
    x.removeAttribute('gh');
    x.removeAttribute('tabindex');
    x.classList.remove(...TOOLBAR_STATES);
  }
  return putCover(main, tm, el);
}

/*
 * The user's own ticked rows taken out (e, #, a menu): they slide out at
 * once, but Gmail keeps them ticked ~1.3s more and its toolbar kept its bulk
 * actions over a list with no tick in it. A click on Refresh there hit
 * Archive (QA Q74, live 2026-12-19). Gmail's plain toolbar (the copy taken
 * when no row was ticked), with the pager as it reads now, stands over it
 * until Gmail drops them. Null when there is no such copy for this list.
 */
export function coverToolbarPlain(): (() => void) | null {
  const main = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
  const tm = main && [...main.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => e.getBoundingClientRect().height > 0);
  if (!main || !tm || !toolbar || document.getElementById(COVER_ID)) return null;
  const r = tm.getBoundingClientRect();
  const cs = getComputedStyle(tm);
  const m = (v: string) => parseFloat(v) || 0;
  // Taken in another layout (split, narrow window): not this toolbar.
  if (Math.abs(r.left - m(cs.marginLeft) - toolbar.left) > 2 || Math.abs(r.width + m(cs.marginLeft) + m(cs.marginRight) - toolbar.width) > 2) return null;
  const el = toolbar.el.cloneNode(true) as HTMLElement;
  const now = tm.querySelector('.Dj');
  const was = el.querySelector('.Dj');
  if (now && was) was.innerHTML = now.innerHTML;
  else was?.remove();
  return putCover(main, tm, el);
}

function putCover(main: HTMLElement, tm: HTMLElement, el: HTMLElement): () => void {
  installStyle();
  const r = tm.getBoundingClientRect();
  const cs = getComputedStyle(tm);
  const m = (v: string) => parseFloat(v) || 0;
  const root = document.createElement('div');
  root.id = COVER_ID;
  root.className = main.className;
  root.setAttribute('role', 'main'); // Gmail's and our toolbar styles hang off it
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  Object.assign(root.style, {
    left: `${r.left - m(cs.marginLeft)}px`,
    top: `${r.top - m(cs.marginTop)}px`,
    width: `${r.width + m(cs.marginLeft) + m(cs.marginRight)}px`,
    height: `${r.height + m(cs.marginTop) + m(cs.marginBottom)}px`,
  });
  root.append(el);
  keepThemeVars(root, main);
  document.body.append(root);
  document.body.classList.add(COVER);
  covers++;
  document.dispatchEvent(new Event(TOOLBAR_COVER_EVENT));
  let done = false;
  return () => {
    if (done) return;
    done = true;
    root.remove();
    if (--covers <= 0) {
      covers = 0;
      document.body.classList.remove(COVER);
    }
  };
}

let target: string | null = null;
let shownAt = 0;
/** Gmail's list may not replace the snapshot before this (a row's return motion is still playing). */
let keepUntil = 0;
/** The copy's first frame, 0 before it. */
let drawnAt = 0;

/*
 * Undo brought conversations back that Gmail's search list won't show until
 * it searches again. The next snapshot of that bundle shows them coming back
 * where they were: the reverse of the row's slide out (lib/keys/rowOut), the
 * rows below making room, Gmail's cursor on the first one.
 */
let comeBack: { key: string; ids: string[]; at: number; cursor: string | null } | null = null;
/*
 * Gmail put a row back in its own list itself and its motion began there
 * (rowOut rowBackIn); then the search again came up as a copy that played
 * the motion from its start: the row below glided down, jumped back up and
 * glided again (z after e, live 2026-12-21). The copy goes on from where
 * that motion is.
 */
const backInAt = new Map<string, number>();
export function noteBackIn(id: string | null) {
  if (id) backInAt.set(id, performance.now());
}
/** `cursor`: the row that keeps the cursor (the email being read), not the first one back. */
export function nextSnapshotBringsBack(key: string, ids: string[], cursor: string | null = null) {
  comeBack = { key, ids, at: Date.now(), cursor };
}
/*
 * Asked before Gmail's list replaces the snapshot: false keeps the snapshot
 * up a little longer (Gmail's cursor is still on its way to the row the
 * snapshot shows it on; it showed on the first row for a frame, live 12-17).
 */
/*
 * Undo searches the bundle again (watch.ts researchOnce): the copy showed the
 * list from its top and Gmail's new list came at its top, so z in a list
 * scrolled down to the row threw you back to the first row (live 2026-12-18,
 * Q52). The copy shows where the list was, and Gmail's list is put there at the swap.
 */
let scrollNext: { key: string; top: number; tops: Map<string, number>; clip: number; at: number } | null = null;
let snapScroll = 0;
/** Before Undo searches again: where the list is scrolled to and where its rows stand. */
export function nextSnapshotScrolled(key: string) {
  const sc = listScroller();
  const top = sc?.scrollTop ?? 0;
  const tops = new Map<string, number>();
  const rows = visibleRows().filter((r) => !r.closest('#gb-snap'));
  if (top > 0) for (const r of rows) {
    const id = rowId(r);
    if (id) tops.set(id, r.getBoundingClientRect().top);
  }
  // The copy's top edge: where the list's table starts now, or the top of the
  // area the list scrolls in once the table's top is scrolled out of it.
  const table = rows[0]?.closest('table');
  const clip = Math.max(table ? table.getBoundingClientRect().top - (parseFloat(getComputedStyle(table).marginTop) || 0) : 0, listViewTop(sc));
  scrollNext = top > 0 && tops.size ? { key, top, tops, clip, at: Date.now() } : null;
}
/*
 * Where the list is: its scroll and the row Gmail's cursor is on. Refresh
 * reads the inbox pages and comes back to the list, which Gmail then builds
 * anew at its top with no cursor: ↓ started again from the first row
 * (live 2026-12-19, Q68). Refresh puts the list back where it was.
 */
export type ListPlace = { top: number; id: string | null; index: number };
export function listPlace(): ListPlace | null {
  const rows = visibleRows().filter((r) => !r.closest('#gb-snap'));
  const index = rows.findIndex((r) => r.classList.contains('btb'));
  const top = listScroller()?.scrollTop ?? 0;
  if (index <= 0 && top <= 0) return null;
  return { top, id: index >= 0 ? rowId(rows[index]!) : null, index };
}
/*
 * Put Gmail's list back at `place`: its cursor first (cursorTo; the copy
 * stays up until it is there: the returned check says so), then the scroll
 * (scrollListTo).
 */
export function restoreListPlace(place: ListPlace): () => boolean {
  const rows = visibleRows().filter((r) => !r.closest('#gb-snap'));
  if (!rows.length || place.index < 0) return () => true;
  let i = place.id ? rows.findIndex((r) => rowId(r) === place.id) : -1;
  if (i < 0) i = Math.min(place.index, rows.length - 1);
  const want = rowId(rows[i]!);
  cursorTo(rows, i);
  return () => {
    const now = visibleRows().find((r) => !r.closest('#gb-snap') && r.classList.contains('btb'));
    return !!now && rowId(now) === want;
  };
}
/** The list stays scrolled where it is while Gmail's cursor is moved for the user, until they do something. */
export function keepListScroll(ms: number) {
  const sc = listScroller();
  if (sc) keepScroll(sc, sc.scrollTop, ms);
}
/** The list scrolled back to where `place` had it. */
export function scrollListTo(place: ListPlace) {
  const sc = listScroller();
  if (sc && place.top > 0) {
    sc.scrollTop = place.top;
    // Gmail scrolls after its cursor a moment later still: 320px off after a Refresh (live 2026-12-22, Q177).
    keepScroll(sc, sc.scrollTop);
  }
  dbg('refresh: list back at row', place.index, 'scrolled', place.top);
}
/*
 * Where the list can be seen from: the top of the box it scrolls in, or under
 * the toolbar when that stands over the box's top. Beside an open email
 * Gmail's list box starts under the bundle's header and the toolbar (live
 * 2026-12-20: box at 64px, toolbar 124-162px): an undo copy from the box's top
 * covered the toolbar for all of Undo (Q93).
 */
export function listViewTop(sc: HTMLElement | null = listScroller()): number {
  if (!sc) return 0;
  const sb = sc.getBoundingClientRect();
  let top = sb.top;
  const bar = [...document.querySelectorAll<HTMLElement>('[gh="tm"]')].find((e) => !e.closest('#gb-snap, #gb-snap-tb') && e.getBoundingClientRect().height > 0);
  if (bar && !sc.contains(bar)) {
    const b = bar.getBoundingClientRect();
    if (b.bottom > top && b.bottom < sb.bottom && b.left < sb.right && b.right > sb.left) top = b.bottom;
  }
  return top;
}
/** The element Gmail's list scrolls in. */
export function listScroller(): HTMLElement | null {
  let e = visibleRows()[0]?.parentElement ?? null;
  while (e && e !== document.body) {
    const o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e;
    e = e.parentElement;
  }
  return null;
}

let gate: { ok: () => boolean; ms: number; until: number; set: number } | null = null;
export function gateSwap(ok: () => boolean, ms: number) {
  // The wait counts from when Gmail's list is in (a search took 1.7s live), not from now.
  gate = { ok, ms, until: 0, set: Date.now() };
}
const BACK_IN = 240;
const MAKE_ROOM = 200;
const swapListeners = new Set<() => void>();

/** A snapshot is standing in for Gmail's list. */
export const snapshotUp = () => !!overlay;
export const snapshotKey = () => target;
/** Run after the real rows replace the snapshot (or it is dropped). */
export function onSwap(fn: () => void) {
  swapListeners.add(fn);
  return () => swapListeners.delete(fn);
}

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const rise = Array.from({ length: 12 }, (_, i) => `#gb-snap.rise tr.zA:nth-child(${i + 1}){animation-delay:${i * 22}ms}`).join('\n');
  st.textContent = `
#gb-snap { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; }
body.gb-snap div[role="main"]:not(#gb-snap) tr.zA, body.gb-snap div[role="main"]:not(#gb-snap) td.TC { visibility: hidden !important; }
/* Gmail's empty list while it searches (z in a bundle) has its page footer ("Program Policies") halfway up: it showed through the copy's rows (live 2026-12-19). */
body.gb-snap div[role="main"]:not(#gb-snap):not(:has(tr.zA)) .l2 { visibility: hidden !important; }
#gb-snap-tb { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
body.gb-snap [gh="tm"] { visibility: hidden !important; }
#${COVER_ID} { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
body.${COVER} div[role="main"]:not(#${COVER_ID}):not(#gb-snap-tb) [gh="tm"] { visibility: hidden !important; }
/* Gmail's own loading spinner (div.sq around .GOJTSe, verified 2026-12-13) shows in the middle of
   the list when a search is slow: the snapshot already stands in for the list, so it doesn't. */
body.gb-snap div.sq:has(.GOJTSe) { visibility: hidden !important; }
body.gb-snap tr.zA[data-gb-under] { content-visibility: hidden; }
#gb-snap tr.zA[data-gb-far] { content-visibility: auto; }
#gb-snap.rise tr.zA { animation: gb-rise 260ms cubic-bezier(.2,0,0,1) both; }
${rise}
@keyframes gb-back-in { from { opacity: 0; translate: 32px 0; } to { opacity: 1; translate: 0 0; } }
@keyframes gb-make-room { from { transform: translateY(calc(var(--gb-room, 0px) * var(--gb-rooms, 1))); } to { transform: none; } }
#gb-snap tr.zA[data-gb-back] { animation: gb-back-in ${BACK_IN}ms cubic-bezier(.2,0,0,1) 60ms both; }
#gb-snap tr.zA[data-gb-room] { animation: gb-make-room ${MAKE_ROOM}ms cubic-bezier(.2,0,0,1) both; }
@media (prefers-reduced-motion: reduce) { #gb-snap-tb { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
body.gb-snap [gh="tm"] { visibility: hidden !important; }
#gb-snap.rise tr.zA, #gb-snap tr.zA[data-gb-back], #gb-snap tr.zA[data-gb-room] { animation: none; } }`;
  document.head.append(st);
}

/**
 * Show `key`'s rows over the list now. Returns false when we know too
 * little (never saw a bundle list, or no rows for it).
 */
export function showSnapshot(
  key: string,
  hash: string,
  opts: { rise?: boolean; viewAll?: boolean; ids?: string[]; gmail?: boolean; cursor?: string | null; around?: boolean; liveBar?: boolean } = {},
): boolean {
  // z before Gmail's Undo: the copy up already is this search's too, or another bundle takes over.
  if (heldFor !== null) {
    const same = held && !!overlay && heldFor === key;
    heldFor = null;
    held = false;
    if (same) {
      shownAt = Date.now();
      return true;
    }
  }
  if (held) return true; // a frozen list stays until it is released
  /*
   * This bundle's copy is up already: it waited for Gmail to be done with the
   * last one, and now Gmail goes there. A new one took its place, the cursor
   * back on its first row and what was ticked on it gone (QA 2026-12-22, Q220).
   */
  if (overlay?.isConnected && target === key && !Object.values(opts).some(Boolean) && comeBack?.key !== key && scrollNext?.key !== key && !frameOnce) {
    shownAt = Date.now();
    dbg('snapshot: the copy up already stays', key);
    return true;
  }
  dropSnapshot(false);
  // A frozen copy of one of Gmail's own lists (gmail) goes where that list is.
  const once = frameOnce && Date.now() - frameOnce.at < 3000 ? frameOnce : null;
  frameOnce = null;
  const known = once?.frame ?? ((opts.gmail && gmailFrame) || ourFrame);
  if (!known) return false;
  // Its own: noteFrame changes ourFrame while the copy is up, and the copy moved by the difference, over the panel (Jay 2026-12-23).
  const frame = { ...known };
  const main = [...document.querySelectorAll<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)')].find((m) => m.getBoundingClientRect().height > 0);
  // No list at all: Gmail took its whole view out and the new one is not in
  // yet (a bundle clicked with an email open in the right split, ~50ms live,
  // Q85). The copy goes where the list last ended, not a blank page meanwhile.
  if (main) mainBottom = listBottomIn(main);
  else if (!mainBottom) return false;
  readMainAt(main);
  // View all: what it showed last time, or at first the bundle's inbox mail
  // (Gmail adds the archived ones when its list comes, QA 2026-12-12).
  let all = opts.ids ?? ((opts.viewAll && viewIds.get(vkey(hash))) || idsFor(key, hash));
  const copy = (id: string) => (key === HOME_KEY && homeSectionsOn() ? fromHome.get(id) ?? fromSavedHome.get(id) : fromSearch.get(id) ?? fromInbox.get(id) ?? fromPage(id) ?? fromSaved.get(id));
  const unread = new Map(inboxRows.peek().map((r) => [r.id, r.unread]));
  const pick = (id: string) => readLook(copy(id), unread.get(id) ?? droppedRow(id)?.unread); // z shows it before Undo has it back in the inbox
  // A conversation the inbox files under the label that the bundle's own
  // search left out last time (Gmail matches labels per email): it has no
  // copy and isn't in Gmail's list either. As a gap it kept the bundle from
  // ever showing at once: ↑ onto it in the panel left the other bundle's
  // mail and header under its highlight (live 2026-12-17, 29 of 30 copied).
  const shownLast = !opts.ids && !opts.viewAll && key !== HOME_KEY ? viewIds.get(vkey(hash)) : undefined;
  if (shownLast) {
    const was = new Set(shownLast);
    all = all.filter((id) => was.has(id) || !!pick(id));
  }
  if (left.size) all = all.filter((id) => !left.has(id));
  // Its label was taken off since View all was last on screen.
  if (opts.viewAll && !opts.ids && key.startsWith('label:')) all = all.filter((id) => relabelled.get(id)?.get(key.slice('label:'.length))?.on !== false);
  const ids = all.slice(0, MAX_ROWS);
  const clones = ids.map(pick);
  // A gap in the middle would show a list that jumps on swap; better none at all.
  // Missing only at the end is fine: after a page load only the inbox's first
  // page was on screen, and a bundle with older mail on later pages sat blank
  // on its first visit (QA 2026-12-17, D30). Its newer rows show; Gmail's list
  // adds the older ones below them, nothing above moves.
  const have = clones.findIndex((r) => !r);
  const n = have < 0 ? clones.length : have;
  const tail = !opts.ids && !opts.viewAll && key !== HOME_KEY && clones.slice(n).every((r) => !r);
  let rows = (tail ? clones.slice(0, n) : clones).filter((r): r is HTMLElement => !!r);
  if (!rows.length || rows.length < (tail ? n : ids.length)) {
    dbg('snapshot: ids', ids.length, 'clones', rows.length, 'missing', ids.filter((id) => !fromSearch.get(id) && !fromInbox.get(id) && !fromSaved.get(id)), 'inbox clones', fromInbox.size, 'saved', fromSaved.size);
    return false;
  }
  if (rows.length < ids.length) dbg('snapshot: newest', rows.length, 'of', ids.length, '(older ones not seen since the load)');
  // A label's ids come in inbox order, which isn't date order when the inbox
  // has sections (Multiple Inboxes, Important first). Gmail's search lists by
  // date, so do the same or the rows reshuffle when the real ones swap in.
  if (key !== HOME_KEY) rows = byDate(rows);
  installStyle();
  /*
   * All that is read off the page comes first, then the copy goes in. Each
   * read after a change has the browser style and lay out Gmail's page again,
   * ~80ms live: five of them held the page for 0.35s, and the email z brings
   * back came that much later (live 2026-12-22, Q199).
   */
  // Beside an open email (a frame taken here, snapshotHereOnce) the toolbar is
  // copied as it is too: the saved one is the full-width list's, and Undo while
  // reading showed the email's actions in the list's column, the Select box
  // 200px to the right, for the whole search (QA Q81, live 2026-12-19).
  const liveBar = opts.liveBar || once ? liveToolbarCopy() : null;
  const newBar = liveBar ?? toolbarCopy(ids.length, all.length);
  const hovered = !!mouse && visibleRows().some((r) => r.classList.contains('aqw'));
  // Rebuild the chain of containers Gmail's row styles depend on, classes only.
  const root = document.createElement('div');
  root.id = 'gb-snap';
  // Gmail's and our skin's row styles hang off div[role="main"]. Every
  // lookup of ours that could meet this one skips #gb-snap or takes the
  // first match (Gmail's, earlier in the page).
  root.setAttribute('role', 'main');
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  let parent: HTMLElement = root;
  const boxes: HTMLElement[] = [];
  let tbody: HTMLElement | null = null;
  const scrolledNow = !!(scrollNext && scrollNext.key === key && Date.now() - scrollNext.at < 3000);
  const around = !!opts.around && !scrolledNow;
  const tableBox = frame.chain[frame.chain.length - 1]!.getBoundingClientRect();
  const under = visibleRows().map((r) => ({ r, h: r.getBoundingClientRect().height }));
  const css = under[0] && getComputedStyle(under[0].r);
  const pad = css ? (parseFloat(css.paddingTop) || 0) + (parseFloat(css.paddingBottom) || 0) : 0;
  const rowH = under[0]?.h || 40;
  for (const [i, el] of frame.chain.entries()) {
    const c = el.cloneNode(false) as HTMLElement;
    c.removeAttribute('id');
    c.removeAttribute('style');
    // The list as it was when this frame was taken: a bundle clicked beside an
    // open email showed its copy in two-line rows, then they shrank when
    // Gmail's list came (live 2026-12-19, Q90).
    if (!once && frame.classes?.[i] !== undefined) c.className = frame.classes[i]!;
    if (once) c.style.width = `${once.widths[i]}px`;
    boxes.push(c);
    parent.append(c);
    // What Gmail shows beside the list inside its own boxes (its search page's
    // "Get a quick summary" above the rows) comes along: it went for the whole
    // Refresh on a Gmail search, and the rows sat under an empty band (live 2026-12-19).
    if (around && i > 0 && el.parentElement) {
      let before = true;
      for (const sib of el.parentElement.children) {
        if (sib === el) { before = false; continue; }
        if (!(sib instanceof HTMLElement)) continue;
        // Only what stands above or below the rows, in their column: never the email beside them in a split.
        const b = sib.getBoundingClientRect();
        if (b.height <= 0 || Math.min(b.right, tableBox.right) - Math.max(b.left, tableBox.left) < tableBox.width / 2) continue;
        const copy = sib.cloneNode(true) as HTMLElement;
        for (const x of [copy, ...copy.querySelectorAll('*')]) { x.removeAttribute('id'); x.removeAttribute('tabindex'); }
        if (before) c.before(copy);
        else parent.append(copy);
      }
    }
    parent = c;
    if (el.tagName === 'TABLE') {
      const cg = el.querySelector(':scope > colgroup');
      if (cg) c.append(cg.cloneNode(true));
      tbody = document.createElement('tbody');
      c.append(tbody);
      // Home as sections (lib/home/view): its cards are drawn by CSS that also matches #gb-snap.gbh-snap.
      // The table is copied from the list on screen now, so set Home's inset here
      // too, or the cards start 16px wide and jump in when the real rows swap.
      c.classList.remove('gbh-table');
      if (rows.some((r) => r.classList.contains('gbh-row'))) {
        c.classList.add('gbh-table');
        tbody.classList.add('gbh-tbody');
        root.classList.add('gbh-snap');
        installHomeStyle();
      }
      break;
    }
  }
  if (!tbody) return false;
  /*
   * Rows far out of sight are styled and laid out only when they come near:
   * with 82 rows the copy was a third of all there is to style, and z just
   * after e stood still for it (live 2026-12-22, Q206).
   */
  const from = scrolledNow ? scrollNext!.top : 0;
  const near = [Math.floor((from / rowH) * 0.7) - 6, Math.ceil(((from + innerHeight) / rowH) * 1.3) + 4] as const;
  const plain = !root.classList.contains('gbh-snap');
  for (const [i, r] of rows.entries()) {
    const c = r.cloneNode(true) as HTMLElement;
    if (once) c.classList.add(...once.look);
    if (plain && (i < near[0] || i > near[1])) {
      c.setAttribute('data-gb-far', '');
      c.style.containIntrinsicHeight = `auto ${rowH - pad}px`;
    }
    tbody.append(c);
  }
  const back = comeBack && comeBack.key === key && Date.now() - comeBack.at < 3000 ? new Set(comeBack.ids) : null;
  const keeps = back ? comeBack!.cursor : null;
  comeBack = null;
  const scrolled = scrollNext && scrollNext.key === key && Date.now() - scrollNext.at < 3000 ? scrollNext : null;
  scrollNext = null;
  snapScroll = scrolled?.top ?? 0;
  const backRows = back ? [...tbody.children].filter((r) => back.has(rowId(r) ?? '')) : [];
  // Gmail puts its cursor on the first row of a new list; a row back from Undo takes it.
  const cursorRow = opts.cursor ? [...tbody.children].find((r) => rowId(r) === opts.cursor) : undefined;
  // One cursor: a copy keeps the class of the row Gmail had it on. Home's
  // sections show rows in their own order (CSS order): the first shown one
  // has it, not Gmail's newest (live 2026-12-19, Q84).
  const homeFirst = root.classList.contains('gbh-snap')
    ? [...tbody.children].reduce<Element | null>((a, r) => (!a || (+(r as HTMLElement).style.order || 0) < (+(a as HTMLElement).style.order || 0) ? r : a), null)
    : null;
  for (const r of tbody.querySelectorAll(':scope > .btb')) r.classList.remove('btb');
  ([...tbody.children].find((r) => keeps && rowId(r) === keeps) ?? backRows[0] ?? cursorRow ?? homeFirst ?? tbody.firstElementChild)?.classList.add('btb');
  keepUntil = 0;
  if (backRows.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const first = backRows[0]!;
    for (const r of backRows) r.setAttribute('data-gb-back', '');
    // A row after rows back was that many rows higher before: it glides down to make room.
    const after = [...tbody.children].slice([...tbody.children].indexOf(first) + 1).filter((r) => !back!.has(rowId(r) ?? ''));
    for (const r of after) {
      r.setAttribute('data-gb-room', '');
      const above = backRows.filter((b) => b.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING).length;
      (r as HTMLElement).style.setProperty('--gb-rooms', String(above));
    }
    keepUntil = Date.now() + BACK_IN + 60;
    const began = backRows.map((r) => backInAt.get(rowId(r) ?? '')).filter((t): t is number => t !== undefined && performance.now() - t < 3000);
    if (began.length) {
      const ago = performance.now() - Math.min(...began);
      if (ago >= BACK_IN + 60) {
        for (const r of [...backRows, ...after]) r.removeAttribute(r.hasAttribute('data-gb-back') ? 'data-gb-back' : 'data-gb-room');
        keepUntil = 0;
      } else {
        for (const r of backRows) (r as HTMLElement).style.animationDelay = `${Math.round(60 - ago)}ms`;
        for (const r of after) (r as HTMLElement).style.animationDelay = `${Math.round(-ago)}ms`;
        keepUntil = Date.now() + Math.round(BACK_IN + 60 - ago);
      }
      dbg('snapshot: the return motion goes on from', Math.round(ago), 'ms');
    }
  }
  const bottom = mainBottom;
  // A list scrolled down: the header above it was scrolled away and rows stood
  // there; the copy starts as high as the list did, or the band under the
  // toolbar sat empty while Refresh read the inbox (live 2026-12-19).
  // A frame taken here (snapshotHereOnce) is the scrolled list's own: its top
  // is the table's, far above the screen, and the copy drew its rows over the
  // bundle's header and the toolbar for all of Undo while reading
  // (right split, e then z on a mail low in the list, live 2026-12-20, Q93).
  const top = scrolled ? (once ? Math.max(scrolled.clip, 0) : Math.min(frame.top, Math.max(scrolled.clip, 0))) : frame.top;
  Object.assign(root.style, { left: `${frame.left}px`, top: `${top}px`, width: `${frame.width}px`, height: `${Math.max(0, bottom - top)}px` });
  if (opts.rise) root.classList.add('rise');
  keepThemeVars(root);
  /*
   * Gmail's rows are out of sight under it: what is in them is not styled
   * with the page each time something is put in it (Q206). They keep their
   * height, or the list would scroll and count as gone.
   */
  underH = under.length && under.every((u) => u.h === under[0]!.h) ? under[0]!.h - pad : null;
  for (const { r, h } of under) {
    r.setAttribute('data-gb-under', '');
    r.style.containIntrinsicHeight = `${h - pad}px`;
  }
  document.body.append(...(newBar ? [root, newBar] : [root]));
  document.body.classList.add('gb-snap');
  if (around) {
    // Gmail's boxes above the rows came along: the copy starts higher, its table where the list's is.
    const t = root.querySelector('table');
    const up = t ? t.getBoundingClientRect().top - (parseFloat(getComputedStyle(t).marginTop) || 0) - frame.top : 0;
    if (up > 0.5) Object.assign(root.style, { top: `${top - up}px`, height: `${Math.max(0, bottom - top + up)}px` });
  }
  // Read with the rows' places below, before either is written.
  const room = backRows.length && keepUntil ? -Math.round(backRows[0]!.getBoundingClientRect().height) : null;
  if (scrolled) {
    // The copy's rows where Gmail's stood: a row above the one coming back (rows below it are about to glide).
    const firstBack = backRows[0] ? [...tbody.children].indexOf(backRows[0]) : Infinity;
    const anchor = [...tbody.children].find((r, i) => i < firstBack && scrolled.tops.has(rowId(r) ?? '')) ?? [...tbody.children].find((r) => scrolled.tops.has(rowId(r) ?? ''));
    const dy = anchor ? scrolled.tops.get(rowId(anchor)!)! - anchor.getBoundingClientRect().top : 0;
    // The table moves, not the outer box: Gmail's own scroller is among the
    // copied containers (div.Nu, overflow auto, as tall as the screen), and
    // moving it up 810px left only its last 10px on screen: a blank list for
    // all of Refresh in a bundle scrolled down (live 2026-12-19, 1.0.297).
    if (Math.abs(dy) > 0.5) root.querySelector<HTMLElement>('table')?.style.setProperty('transform', `translateY(${Math.round(dy)}px)`);
  }
  // Measured before the first paint, so the rows below start where they were.
  if (room !== null) root.style.setProperty('--gb-room', `${room}px`);
  bar = newBar;
  barFrom = liveBar ? mainAt?.rest : toolbar?.mainLeft;
  overlay = root;
  drawnAt = 0;
  const made = performance.now();
  requestAnimationFrame(() => {
    if (overlay !== root) return;
    drawnAt = performance.now();
    // Its motion starts with this frame, not when it was made: Gmail holds the page up ~0.1-0.3s right after (Q299).
    if (keepUntil) keepUntil += Math.round(drawnAt - made);
  });
  narrow = once ? { root, boxes, frame } : null;
  startCopyWheel();
  followMain(root, frame);
  target = key;
  shownAt = Date.now();
  if (hovered && mouse) hoverSnapshot(mouse.x, mouse.y);
  dbg('snapshot up', key, rows.length);
  return true;
}

/** The copy up stands beside an open email (snapshotHereOnce). */
let narrow: { root: HTMLElement; boxes: HTMLElement[]; frame: Frame } | null = null;
/**
 * The email beside the copy was closed: the copy takes the full-width list's
 * place and look, or its rows stood narrow in half the page until Gmail's list
 * was searched again (2026-12-22, Q232).
 */
export function widenSnapshot() {
  const n = narrow;
  narrow = null;
  if (!n || overlay !== n.root || !ourFrame) return;
  const f = ourFrame;
  Object.assign(n.root.style, { left: `${f.left}px`, width: `${f.width}px` });
  n.frame.mainLeft = f.mainLeft; // followMain goes by it
  for (const [i, c] of n.boxes.entries()) {
    c.style.width = '';
    if (n.boxes.length === f.chain.length && f.classes?.[i] !== undefined) c.className = f.classes[i]!;
  }
  const count = n.root.querySelectorAll('tr.zA').length;
  const wide = bar && toolbarCopy(count, count);
  if (!wide) return;
  bar!.replaceWith(wide);
  bar = wide;
  barFrom = toolbar?.mainLeft;
}

/** The height of what is in Gmail's rows, when all had the same as the copy went up. */
let underH: number | null = null;
/**
 * The same for the list Gmail drew since, but for `keep`, about to be worked
 * on: each tick there styled the whole page twice, ~100ms each (live 2026-12-22, Q218).
 */
export function hideUnder(keep: (Element | undefined)[]) {
  if (!overlay || underH === null) return;
  for (const r of visibleRows()) {
    if (keep.includes(r) || r.hasAttribute('data-gb-under')) continue;
    r.setAttribute('data-gb-under', '');
    r.style.containIntrinsicHeight = `${underH}px`;
  }
}

let held = false;
/**
 * Keep the snapshot up whatever Gmail shows under it, until released or
 * replaced: Refresh reads inbox pages under a frozen copy of the list.
 */
export function holdSnapshot(on: boolean) {
  held = on && !!overlay;
}

/**
 * Keep the copy up until `key` is searched again (showSnapshot takes it over
 * then) or another list is shown. null: tells whether it was still waiting.
 */
let heldFor: string | null = null;
export function holdUntilSearched(key: string | null): boolean {
  const was = heldFor !== null && held && !!overlay;
  heldFor = key;
  if (key !== null) held = !!overlay;
  return was;
}

/** The wheel scrolls the copy from the moment it is up (wheelShift). */
function startCopyWheel() {
  wheelShift = 0;
  wheelBase = parseFloat(/translateY\((-?[\d.]+)px\)/.exec(overlay?.querySelector<HTMLElement>('table')?.style.transform ?? '')?.[1] ?? '0') || 0;
  window.addEventListener('wheel', onCopyWheel, { capture: true, passive: false });
}

/*
 * The wheel over the list while a copy stands in: Gmail's list under it
 * scrolled, the copy stood still (~5s of Refresh, ~2.5s of an Undo's
 * search), and the list came back where it was (live 2026-12-21, Q121,
 * Q122). The copy scrolls, and Gmail's list is put where it was scrolled to
 * at the swap.
 */
let wheelShift = 0;
let wheelBase = 0;
/*
 * Gmail focuses its cursor row a moment after its list is in, and the
 * browser scrolls the list to it: the first row, the scroll the user gave the
 * copy undone. The list stays where it was put, until the user moves it.
 */
function keepScroll(sc: HTMLElement, top: number, ms = 1500) {
  // Our own keys to Gmail (j, k, o) are not the user's.
  const user = (e: Event) => {
    if (e.isTrusted) end();
  };
  const onScroll = () => {
    if (Math.abs(sc.scrollTop - top) < 1) return;
    sc.scrollTop = top;
    dbg('snapshot: the list kept where it was');
  };
  const end = () => {
    clearTimeout(timer);
    sc.removeEventListener('scroll', onScroll);
    for (const t of ['wheel', 'keydown', 'pointerdown'] as const) window.removeEventListener(t, user, true);
  };
  const timer = setTimeout(end, ms);
  sc.addEventListener('scroll', onScroll);
  for (const t of ['wheel', 'keydown', 'pointerdown'] as const) window.addEventListener(t, user, true);
}
function onCopyWheel(e: WheelEvent) {
  if (!overlay || e.ctrlKey || !e.deltaY) return;
  const box = overlay.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) return;
  const t = overlay.querySelector<HTMLElement>('table');
  if (!t) return;
  e.preventDefault();
  const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * box.height : e.deltaY;
  // Down until the last row is at the copy's bottom; up until the list's top (it was scrolled snapScroll down).
  const room = Math.max(0, t.getBoundingClientRect().bottom - box.bottom);
  const next = Math.round(Math.max(-snapScroll, Math.min(wheelShift + room, wheelShift + px)));
  if (next === wheelShift) return;
  wheelShift = next;
  t.style.setProperty('transform', `translateY(${Math.round(wheelBase - wheelShift)}px)`);
}

/** Freeze the list on screen as it is now. False if it can't be copied. */
export function freezeList(key: string, hash: string, search: boolean, ours = true, liveBar = false): boolean {
  // The copy shows the list as it stands: scrolled where it is, the cursor on its row.
  const cur = visibleRows().find((r) => !r.closest('#gb-snap') && r.classList.contains('btb'));
  nextSnapshotScrolled(key);
  const ids = capture(hash, search, ours);
  if (!ids?.length || !showSnapshot(key, hash, { ids, gmail: !ours, cursor: cur ? rowId(cur) : null, around: !ours, liveBar })) {
    scrollNext = null;
    return false;
  }
  holdSnapshot(true);
  return true;
}

/*
 * ↑ ↓ j k pressed while the snapshot stands in: they are held and replayed
 * on Gmail's list when it comes, so its cursor ends up right. Move the
 * snapshot's cursor now too, so the key shows at once. Not in Home's
 * sections, where Gmail's own order differs from the order shown.
 */
export function moveSnapshotCursor(key: string) {
  const dir = key === 'ArrowDown' || key === 'j' ? 1 : key === 'ArrowUp' || key === 'k' ? -1 : 0;
  if (!dir || !overlay || overlay.classList.contains('gbh-snap')) return;
  const rows = copyRows();
  const i = rows.findIndex((r) => r.classList.contains('btb'));
  const next = rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + dir))];
  if (!next || next === rows[i]) return;
  rows[i]?.classList.remove('btb');
  next.classList.add('btb');
}

/**
 * A row clicked on the copy, or x / s on its cursor's row (id null): it shows
 * on the copy at once, and Gmail does it once its own list is in. The tick
 * showed only then, ~3.9s after the click (live 2026-12-22, Q170).
 */
export function pickOnSnapshot(id: string | null, act: 'open' | 'tick' | 'star' | 'read' | 'cursor') {
  if (!overlay) return;
  const rows = copyRows();
  const row = rows.find((r) => (id ? rowId(r) === id : r.classList.contains('btb')));
  if (!row) return;
  if (act === 'read') {
    // Its envelope button: Gmail's cursor stays where it is.
    return readClasses(row, !row.classList.contains('zE'));
  }
  for (const r of rows) r.classList.toggle('btb', r === row);
  if (act === 'tick') {
    const on = row.classList.toggle('x7');
    const box = row.querySelector('[role="checkbox"]');
    box?.setAttribute('aria-checked', String(on));
    box?.classList.toggle('T-Jo-Jp', on);
  } else if (act === 'star') row.querySelector('td.apU .T-KT')?.classList.toggle('T-KT-Jp');
}

const copyRows = () => [...(overlay?.querySelectorAll<HTMLElement>('tr.zA') ?? [])].filter((r) => !r.dataset.gbLeft);

/** How many rows the copy has left. */
export const leftOnSnapshot = () => copyRows().length;

/** The conversation the copy's cursor is on. */
export function snapshotCursor(): string | null {
  const r = copyRows().find((x) => x.classList.contains('btb'));
  return r ? rowId(r) : null;
}

/** The conversation under the copy's cursor, as the label picker names it; null with rows ticked on the copy. */
export function snapshotTarget(): { id: string; subject: string; from: string } | null {
  const rows = copyRows();
  const r = rows.find((x) => x.classList.contains('btb'));
  const id = r && rowId(r);
  if (!r || !id || rows.some((x) => x.classList.contains('x7'))) return null;
  return {
    id,
    subject: (r.querySelector('.bog, .y6')?.textContent ?? '').trim(),
    from: (r.querySelector('.yW [email], .yX [email], [email]')?.getAttribute('name') ?? '').trim(),
  };
}

/*
 * e or d on the copy: its row leaves at once, as in Gmail's list, and Gmail
 * archives it once that list is in (controller). `left` keeps it out of a copy
 * made anew meanwhile, until Gmail has done it.
 */
const left = new Set<string>();
/** Where each one was, and how to end its motion now. */
const places = new Map<string, { row: HTMLElement; at: Element | null; body: Element; end: () => void }>();
/**
 * The cursor's row leaves the copy, or the row `which` (its own button, whatever is ticked);
 * its id, or null when it can't (rows ticked, its last one unless `lastToo`, Home's sections).
 */
export function leaveSnapshot(which?: string, lastToo = false): string | null {
  if (!overlay || overlay.classList.contains('gbh-snap')) return null;
  const rows = copyRows();
  const i = rows.findIndex((r) => (which ? rowId(r) === which : r.classList.contains('btb')));
  const row = rows[i];
  const id = row && rowId(row);
  if (!row || !id || (rows.length < 2 && !lastToo) || (!which && rows.some((r) => r.classList.contains('x7')))) return null;
  if (row.classList.contains('btb')) {
    row.classList.remove('btb');
    (rows[i + 1] ?? rows[i - 1])?.classList.add('btb');
  }
  left.add(id);
  row.dataset.gbLeft = '1';
  const below = rows.slice(i + 1);
  const h = below[0] ? below[0].getBoundingClientRect().top - row.getBoundingClientRect().top : 0;
  let fade: Animation | undefined;
  const end = () => {
    if (!row.isConnected) return;
    row.remove();
    fade?.cancel();
    laidOut(below.map((r) => [r, -h] as const));
  };
  places.set(id, { row, at: rows[i + 1] ?? null, body: row.parentElement!, end });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) end();
  else {
    // As a row leaving Gmail's list (lib/keys/rowOut): it fades aside, the rows below close up in the same motion.
    // Aside on `translate`: `transform` is the glide it can still be in for the row before it (e e: it dropped back a whole row, Q295).
    fade = row.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '32px 0' }], { duration: 170, easing: 'ease', fill: 'forwards' });
    glideOn(below.map((r) => [r, -h] as const), MAKE_ROOM, 50);
    // Not once it came back meanwhile (z).
    afterGlide(MAKE_ROOM + 50)(() => row.dataset.gbLeft && end());
  }
  return id;
}
/**
 * The row of the copy under the mouse shows Gmail's buttons (its class aqw),
 * as in Gmail's list: for the ~3s the copy stands in after a z no row did, and
 * a click where Archive sits opened the email (2026-12-22, Q185).
 */
export function hoverSnapshot(x: number, y: number) {
  mouse = { x, y };
  if (!overlay || scanning.peek() || overlay.classList.contains('gbh-snap')) return;
  const box = overlay.getBoundingClientRect();
  const inside = x >= box.left && x < box.right && y >= box.top && y < box.bottom;
  let over: HTMLElement | undefined;
  if (inside) over = copyRows().find((r) => {
    const b = r.getBoundingClientRect();
    return y >= b.top && y < b.bottom && x >= b.left && x < b.right;
  });
  for (const r of overlay.querySelectorAll('tr.zA.aqw')) if (r !== over) r.classList.remove('aqw');
  over?.classList.add('aqw');
}

let mouse: { x: number; y: number } | null = null;

/** Gmail has taken these out itself by now, or they stay after all. */
export function leftDone(ids: string[]) {
  for (const id of ids) {
    left.delete(id);
    places.delete(id);
  }
}
/**
 * The rows ticked on the copy leave it together: all of them stood there for ~2s
 * after the e, and a bundle picked in that time lost it (QA 2026-12-22, Q254).
 * Null with none ticked, or every row (then the bundle is cleared, in Gmail's list).
 */
export function leaveTicked(): string[] | null {
  if (!overlay || overlay.classList.contains('gbh-snap')) return null;
  const rows = copyRows();
  const ids = rows.filter((r) => r.classList.contains('x7')).map(rowId);
  if (!ids.length || ids.length === rows.length || ids.some((id) => !id)) return null;
  for (const id of ids) leaveSnapshot(id!);
  return ids as string[];
}
/** z before Gmail was asked: the row comes back into the copy, with the cursor. */
export function returnToSnapshot(id: string) {
  const p = places.get(id);
  leftDone([id]);
  if (!p || !overlay?.contains(p.body)) return;
  p.end();
  delete p.row.dataset.gbLeft;
  // Not ticked, as after Gmail's own Undo.
  p.row.classList.remove('x7');
  const box = p.row.querySelector('[role="checkbox"]');
  box?.setAttribute('aria-checked', 'false');
  box?.classList.remove('T-Jo-Jp');
  for (const r of copyRows()) r.classList.remove('btb');
  p.body.insertBefore(p.row, p.at && p.at.parentElement === p.body ? p.at : null);
  p.row.classList.add('btb');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rows = copyRows();
  const h = p.row.getBoundingClientRect().height;
  const easing = 'cubic-bezier(.2,0,0,1)';
  p.row.animate([{ opacity: 0, translate: '32px 0' }, { opacity: 1, translate: '0 0' }], { duration: BACK_IN, delay: 60, easing, fill: 'backwards' });
  glideAfter(rows.slice(rows.indexOf(p.row) + 1).map((r) => [r, h] as const), MAKE_ROOM);
}

/** Take the snapshot down; `swapped` when Gmail's real list is there. */
export function dropSnapshot(swapped = true) {
  held = false;
  heldFor = null;
  window.removeEventListener('wheel', onCopyWheel, true);
  if (!overlay) return;
  if (!swapped) gate = null;
  if (swapped && (snapScroll || wheelShift)) {
    const sc = listScroller();
    if (sc) sc.scrollTop = Math.max(0, snapScroll + wheelShift);
    if (sc && wheelShift) {
      dbg('snapshot: the list scrolled as the copy was', wheelShift);
      keepScroll(sc, sc.scrollTop);
    }
  }
  snapScroll = 0;
  wheelShift = 0;
  const shown = swapped ? shownTops(overlay) : null;
  overlay.remove();
  overlay = null;
  bar?.remove();
  bar = null;
  document.body.classList.remove('gb-snap');
  dbg('snapshot down', target, swapped ? `swapped after ${Date.now() - shownAt}ms` : 'dropped');
  target = null;
  if (shown) settleSwap(shown);
  for (const fn of swapListeners) fn();
}

/**
 * Where each row of the copy stands on screen now. With the page held up (Gmail drawing its
 * list), a motion runs on beside it while the page still reads its last frame: rows long in
 * place read 25px higher, and glided there a second time at the swap (z while reading, Q299).
 */
function shownTops(snap: HTMLElement): Map<string, number> {
  for (const a of snap.getAnimations({ subtree: true })) {
    // Not heard of its start yet: the copy's first frame.
    const since = typeof a.startTime === 'number' ? a.startTime : drawnAt;
    if (a.playState === 'running' && since) a.currentTime = performance.now() - since;
  }
  const m = new Map<string, number>();
  for (const r of snap.querySelectorAll<HTMLElement>('tr.zA')) {
    const id = rowId(r);
    if (id) m.set(id, r.getBoundingClientRect().top);
  }
  return m;
}

/*
 * The copy stood for Gmail's list, and Gmail's list has mail the copy didn't
 * (new since the copy was taken, or starred for Home): it popped in at the
 * swap and the rows below jumped down (QA 2026-12-18, Q18). New rows come in
 * the way an undone row comes back, and the rows that move glide to where
 * they are now. A list that has little in common with the copy just shows.
 */
function settleSwap(was: Map<string, number>) {
  settleRows(was, 'swap: rows settled');
}

/** Rows not in `was` come in, rows that moved glide from where `was` had them. */
export function settleRows(was: Map<string, number>, tag: string) {
  if (!was.size || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rows = visibleRows();
  const vh = innerHeight;
  const moves: { r: HTMLElement; dy: number }[] = [];
  const fresh: HTMLElement[] = [];
  let kept = 0;
  for (const r of rows) {
    const id = rowId(r);
    const top = r.getBoundingClientRect().top;
    if (top > vh) continue;
    const old = id ? was.get(id) : undefined;
    if (old === undefined) fresh.push(r);
    else {
      kept++;
      if (Math.abs(old - top) > 1) moves.push({ r, dy: old - top });
    }
  }
  if (!fresh.length && !moves.length) return;
  // Another list, not this one changed: judged by the rows on screen. Against
  // the whole list's length a bundle longer than the screen (50 rows, ~17
  // shown) always read as another list, and its new mail popped in (Q107).
  if (kept < (kept + fresh.length) / 2) return;
  const ease = 'cubic-bezier(.2,0,0,1)';
  for (const { r, dy } of moves) r.animate([{ transform: `translateY(${Math.round(dy)}px)` }, { transform: 'none' }], { duration: MAKE_ROOM, easing: ease });
  for (const r of fresh) r.animate([{ opacity: 0, translate: '32px 0' }, { opacity: 1, translate: '0 0' }], { duration: BACK_IN, delay: 60, easing: ease, fill: 'backwards' });
  dbg(tag, fresh.length, 'new', moves.length, 'moved');
}

/**
 * Called on every read of the page. Gmail's list for the target is there
 * (rows, or its "no results" cell, or an open email): swap. Give up after
 * a few seconds, or if the user went somewhere else.
 */
export function checkSwap(listReady: boolean) {
  if (!overlay) return;
  // Held for this bundle's search (holdUntilSearched) only while it is the one on screen.
  if (held && (heldFor === null || (activeKey.peek() ?? allKey.peek()) === target)) return;
  if ((activeKey.peek() ?? allKey.peek()) !== target) return dropSnapshot(false);
  if (listReady && Date.now() < keepUntil) return; // the return motion ends first (the next read swaps)
  // A slow network: Gmail's searched list came 8s after a z (1.5s a request,
  // live 2026-12-20, Q101). The gate gave up first, so the row back from Undo
  // stayed ticked and the cursor elsewhere. It waits as long as the copy does.
  if (gate && Date.now() - gate.set > 15000) gate = null; // for a list that never came
  if (listReady && gate) {
    gate.until ||= Date.now() + gate.ms;
    if (Date.now() < gate.until && !gate.ok()) return;
    gate = null;
  }
  if (listReady && beforeSwap && !beforeSwap()) return;
  // While a gate waits (a z searches again), the copy stays up for the list:
  // dropped at 5s it left Gmail's empty list on screen for 3s more.
  if (listReady || Date.now() - shownAt > (gate ? 15000 : 5000)) dropSnapshot(true);
}

/**
 * Asked as Gmail's list is about to take over from the copy; false keeps the
 * copy a moment. Rows ticked on the copy are ticked in Gmail's list first:
 * done after, the tick went for ~0.3s and came again (live 2026-12-22, Q170).
 */
let beforeSwap: (() => boolean) | null = null;
export function setBeforeSwap(fn: (() => boolean) | null) {
  beforeSwap = fn;
}

/** Keep the frame in step when the bundle list is on screen (the panel can be resized). */
export function noteFrame() {
  const rows = visibleRows();
  const table = rows[0]?.closest('table');
  const main = table?.closest('div[role="main"]');
  if (!ourFrame || !table || !main) return;
  mainBottom = listBottomIn(main);
  let outer: Element = table;
  while (outer.parentElement && outer.parentElement !== main) outer = outer.parentElement;
  const box = boxOf(table, outer);
  if (box.top < main.getBoundingClientRect().top) return; // scrolled
  const at = readMainAt(main as HTMLElement)!;
  Object.assign(ourFrame, box, { left: box.left - at.shift, mainLeft: at.rest });
}


/**
 * Read or unread as the inbox has it now: it may have been read since the copy was taken. A copy
 * is taken only with no email open, so one read in the right split was bold again for a moment,
 * back from Undo or in its bundle after another one (film, QA 2026-12-23, Q300).
 */
function readClasses(r: Element, unread: boolean) {
  if (r.classList.contains('zE') === unread) return;
  r.classList.toggle('zE', unread);
  r.classList.toggle('yO', !unread);
  // The bold itself is on what is in it: sender, subject, date (verified live 2026-12-23).
  for (const el of r.querySelectorAll('.zF, .yP')) {
    el.classList.toggle('zF', unread);
    el.classList.toggle('yP', !unread);
  }
  for (const el of r.querySelectorAll('.bog > span')) el.classList.toggle('bqe', unread);
  for (const el of r.querySelectorAll('td.xW > span > span')) el.classList.toggle('bq3', unread);
}
function readLook(c: HTMLElement | undefined, unread: boolean | undefined): HTMLElement | undefined {
  if (!c || unread === undefined) return c;
  readClasses(c, unread);
  return c;
}

/** Row copies to save: inbox mail only (newest first), the search's copy before the inbox's. */
export function rowCopies(): { id: string; html: string }[] {
  const out: { id: string; html: string }[] = [];
  for (const r of inboxRows.peek()) {
    if (out.length >= SAVE_MAX) break;
    if (!r.id) continue;
    const c = fromSearch.get(r.id) ?? fromInbox.get(r.id) ?? fromSaved.get(r.id);
    if (c) out.push({ id: r.id, html: c.outerHTML });
  }
  return out;
}

/** Copies saved on an earlier visit. Gmail's row markup is parsed inert (a <template>): nothing in it runs or loads. */
export function restoreRowCopies(list: { id: string; html: string }[], into = fromSaved) {
  const t = document.createElement('template');
  for (const { id, html } of list) {
    if (into.has(id) || typeof id !== 'string' || typeof html !== 'string' || !html.startsWith('<tr')) continue;
    t.innerHTML = `<table><tbody>${html}</tbody></table>`;
    const tr = t.content.querySelector('tr');
    if (tr) into.set(id, document.importNode(tr, true));
  }
}

/*
 * Home's rows too. Its mail (starred, invites) is often older than the
 * inbox's first page, so after a reload Home had no copies and its first
 * visit showed an empty list ~0.4s (live 2026-12-18, Q56). Saved like the
 * bundles' (Jay's pick A, 2026-12-18): on this computer only.
 */
const fromSavedHome = new Map<string, HTMLElement>();
let homeHash: string | null = null;

/** Home's last list: its address and rows, to save. */
export function homeCopies(): { hash: string; rows: { id: string; html: string }[] } | null {
  const ids = homeHash ? viewIds.get(homeHash) : undefined;
  if (!homeHash || !ids?.length) return null;
  const rows: { id: string; html: string }[] = [];
  for (const id of ids.slice(0, SAVE_MAX)) {
    const c = fromHome.get(id) ?? fromSavedHome.get(id);
    if (c) rows.push({ id, html: c.outerHTML });
  }
  return rows.length ? { hash: homeHash, rows } : null;
}

/** Home's list as saved on an earlier visit, until Home is seen again. */
export function restoreHomeCopies(saved: { hash: string; rows: { id: string; html: string }[] }) {
  if (typeof saved?.hash !== 'string' || !Array.isArray(saved.rows) || viewIds.has(saved.hash)) return;
  restoreRowCopies(saved.rows, fromSavedHome);
  const ids = saved.rows.map((r) => r.id).filter((id) => fromSavedHome.has(id));
  if (!ids.length) return;
  viewIds.set(saved.hash, ids);
  homeHash ??= saved.hash;
}
