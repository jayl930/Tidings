/**
 * Shift+E: archive every conversation in a bundle, then go on to the next
 * bundle that still has mail. Gmail does the archiving with its own keys
 * (* a selects the page, e archives), so its Undo toast and z work as usual.
 * Home is never archived this way: it is the to-do list, not inbox mail.
 */
import { advanceOrder, type Bundle } from '../bundles/group';
import { go, owesHere, pendingKey, pickedHere, searchedAgain, searchHash } from '../gmail-dom/nav';
import { undoOnItsWay } from '../gmail-dom/undoOffer';
import { emailOpen } from '../gmail-dom/reader';
import { pressBox } from '../gmail-dom/cursor';
import { visibleRows } from '../gmail-dom/selectors';
import { emptyListShown, isInboxView, keyForHash, listLoading, markArchived, noteGoingEmpty, noteListActionAt, readSoon, undoToast } from '../gmail-dom/watch';
import { clearingNow } from '../gmail-dom/undoOffer';
import { readVisibleRows } from '../gmail-dom/rows';
import { sendPageKey } from '../probe/observe';
import { holdToolbarUntil, isOut, justLeft, rowsOut as slideOut } from './rowOut';
import { activeKey, bundles, heldView, inboxRows, leaving, prefs } from '../state';
import { effect } from '@preact/signals';
import { dbg } from '../debug';
import { onPage } from './typing';
import { dropSnapshot, onSwap, riseSnapshot, settleSnapshot, snapshotUp } from '../gmail-dom/snapshot';

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(20);
  }
  return ok();
}

/*
 * The motion. Gmail's own steps (select all, archive, the list emptying)
 * stay hidden: the rows slide out first, staggered, and the next bundle's
 * rows rise in. Classes live on <body> because Gmail swaps the list's
 * containers when it navigates.
 */
const OUT = 'gb-arch-out';
/** Rows Gmail brought back ticked after an Undo, while we untick them. */
const UNTICK = 'gb-untick';
const IN = 'gb-arch-in';
const STYLE_ID = 'gmail-bundles-archive-style';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const rise = Array.from({ length: 12 }, (_, i) => `body.${IN} div[role="main"]:not(#gb-snap) tr.zA:nth-child(${i + 1}){animation-delay:${i * 22}ms}`).join('\n');
  // No !important on the rows' opacity: their fade would stand still while Gmail is busy (rowOut.ts, Q285).
  st.textContent = `
body.${OUT} div[role="main"]:not(#gb-snap) tr.zA {
  /* Not transform: that is the glide a row can still be in (rowOut.ts). */
  transition: opacity 160ms ease, translate 240ms cubic-bezier(.3,0,.8,.15);
  opacity: 0; translate: 32px 0;
  pointer-events: none;
}
/* Gmail's ticks and blue selection never show: the rows just go: one motion, not select-then-act. */
body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA [role="checkbox"][aria-checked="true"] { visibility: hidden !important; }
body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7, body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7 > td, body:is(.${OUT}, .${UNTICK}) div[role="main"]:not(#gb-snap) tr.zA.x7::after { background: transparent !important; }
/* A bundle cleared while its rows are still the snapshot (the key came before Gmail's list): the copy goes the same way.
   Not the next bundle's copy, which rises in while Gmail's emptied list stays hidden: it faded out as well, and the
   list was blank until Gmail's (~0.7s, up to 2.7s live 2026-12-23, Q306). */
body.${OUT} #gb-snap:not(.rise) tr.zA {
  /* Its rows carry an opacity of their own (snapshot.ts): only an animation goes over that and still runs beside a busy page. */
  animation: gb-arch-fade 160ms ease forwards, gb-arch-aside 240ms cubic-bezier(.3,0,.8,.15) forwards;
}
@keyframes gb-arch-fade { to { opacity: 0; } }
@keyframes gb-arch-aside { to { translate: 32px 0; } }
${Array.from({ length: 12 }, (_, i) => `body.${OUT} #gb-snap:not(.rise) tr.zA:nth-child(${i + 1}){animation-delay:${i * 28}ms}`).join('\n')}
body.${OUT} div[role="main"]:not(#gb-snap) td.TC,
body.${OUT} [gh="tm"] > * { opacity: 0 !important; transition: opacity 120ms ease; }
body.${IN} [gh="tm"] > * { transition: opacity 200ms ease; }
#gb-arch-note {
  position: fixed; z-index: 5; display: flex; align-items: center; justify-content: center; gap: 8px;
  pointer-events: none; font: 500 14px/1.4 'Google Sans', Roboto, system-ui, sans-serif; color: #5f6368;
  opacity: 0; transform: translateY(4px);
  transition: opacity 180ms ease, transform 220ms cubic-bezier(.2,0,0,1);
}
/* The next bundle's copy is there ~0.3s after the key: before that the note came and went in ~0.15s. */
#gb-arch-note.on { opacity: 1; transform: none; transition-delay: 340ms; }
#gb-arch-note i { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #e6f4ea; color: #137333; font-style: normal; font-size: 13px; }
@media (prefers-color-scheme: dark) { #gb-arch-note { color: #bdc1c6; } #gb-arch-note i { background: #1e3a2a; color: #81c995; } }
@keyframes gb-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
body.${IN} div[role="main"]:not(#gb-snap) tr.zA { animation: gb-rise 260ms cubic-bezier(.2,0,0,1) both; }
${rise}
@media (prefers-reduced-motion: reduce) {
  body.${OUT} div[role="main"]:not(#gb-snap) tr.zA { transition: none; translate: none; }
  body.${IN} div[role="main"]:not(#gb-snap) tr.zA { animation: none; }
}`;
  document.head.append(st);
}

/** Slide the rows out, top first. Resolves when they are gone from view. */
export async function rowsOut(rows: HTMLElement[]) {
  installStyle();
  const n = Math.min(rows.length, 12);
  rows.forEach((r, i) => r.style.setProperty('transition-delay', `${Math.min(i, 11) * 28}ms`));
  document.body.classList.add(OUT);
  if (!reduced()) await wait(240 + (n - 1) * 28);
}

/*
 * Gmail takes about a second to archive and load the next bundle. Rather
 * than a blank list, say what happened, centered where the rows were. It
 * only shows if the wait is long enough to notice.
 */
let note: HTMLElement | null = null;
export function showNote(text: string, markText = '✓') {
  // Already saying this (shown when the key came, before Gmail's list): no second fade.
  if (note?.isConnected && note.querySelector('span')?.textContent === text) return;
  // Gmail's list, or our snapshot while Gmail's is out of the page between lists.
  const main = document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)') ?? document.getElementById('gb-snap');
  if (!main) return;
  const r = main.getBoundingClientRect();
  note?.remove();
  note = document.createElement('div');
  note.id = 'gb-arch-note';
  Object.assign(note.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${Math.min(r.height, 240)}px` });
  const mark = document.createElement('i');
  mark.textContent = markText;
  const label = document.createElement('span');
  label.textContent = text;
  if (markText) note.append(mark);
  note.append(label);
  document.body.append(note);
  requestAnimationFrame(() => note?.classList.add('on'));
}
/** Change the note's words in place (no new fade). */
export function setNoteText(text: string) {
  const span = note?.querySelector('span');
  if (span) span.textContent = text;
}
export function hideNote() {
  const n = note;
  note = null;
  if (!n) return;
  n.style.transitionDelay = '0ms';
  n.classList.remove('on');
  setTimeout(() => n.remove(), 240);
}

function clearRowStyles() {
  for (const r of visibleRows()) r.style.removeProperty('transition-delay');
}

/*
 * The next list is already on screen as a snapshot (lib/gmail-dom/snapshot):
 * let it rise in now, and when Gmail's real rows replace it, show them as
 * they are, with no second motion.
 */
export function handOffToSnapshot() {
  hideNote();
  riseSnapshot();
  const off = onSwap(() => {
    off();
    clearRowStyles();
    // A Shift+E already came for the list that just arrived: its rows stay out.
    if (!previewed) document.body.classList.remove(OUT);
  });
}

/** Finish a hand-off: Gmail's list is there, so the snapshot goes now if it hasn't. */
export function endHandOff() {
  if (snapshotUp()) dropSnapshot(true);
  else if (document.body.classList.contains(OUT) && !previewed) rowsIn();
}

/** Let the next list rise in, then drop the classes. */
export function rowsIn() {
  hideNote();
  clearRowStyles();
  document.body.classList.remove(OUT);
  document.body.classList.add(IN);
  setTimeout(() => document.body.classList.remove(IN), 700);
}

const checked = (r: HTMLElement) => !!r.querySelector('[role="checkbox"][aria-checked="true"]');

let busy = false;
/*
 * Another bundle clicked right after e cleared this one: Gmail is not done with these rows, so it waits its
 * turn under its own copy (nav.ts owes). It went at once, and the clear then went on to its own next bundle:
 * the click was lost (QA 2026-12-23, Q316).
 */
let sending: string | null = null;
/*
 * z before the clear had gone on: Gmail undid it, the email was back, and the clear went on to the next
 * bundle all the same (live 2026-12-23, 2 of 3, Q323). It waits for that Undo, and stays.
 */
let undos = 0;
let undoBusy = () => false;
export const setUndoBusy = (fn: () => boolean) => void (undoBusy = fn);
let sent: string[] = [];
/** Gmail undid the last thing done. The emails of the clear under way, which nothing else knows of yet. */
export function noteUndoneNow(): string[] {
  undos++;
  return sent;
}
export const clearSending = () => sending !== null;
/** Picked by the user meanwhile: that is where they go, not on to the next one. */
const pickedElse = (...keys: (string | undefined)[]) => {
  const k = pendingKey();
  return !!k && !keys.includes(k);
};
let lastClear = { key: '', at: 0 };
/*
 * The last clear that moved on to another bundle: where from, where to. Its
 * Undo goes back (QA 2026-12-17, H1: the bundle came back in the panel but
 * the view, highlight and keyboard stayed on the next bundle). Forgotten at
 * the next action, whose Undo is then the one Gmail offers.
 */
let advanced: { from: Bundle; to: string | null; at: number } | null = null;
const backListeners = new Set<(key: string) => void>();
/** Told the bundle an Undo went back to (the panel moves its cursor there). */
export function onBackToCleared(fn: (key: string) => void) {
  backListeners.add(fn);
  return () => backListeners.delete(fn);
}
/** e, d or # (or Gmail's own button for it) on a row or an email: its Undo is that action's, not a clear's or a label change's. */
let listActedAt = 0;
export function noteListAction() {
  advanced = null;
  listActedAt = Date.now();
  noteListActionAt();
}

/**
 * Gmail undid the clear: show that bundle again, as it was before the clear
 * moved on. Only while the view is still the one the clear moved on to.
 */
export function backToCleared(): boolean {
  const a = advanced;
  advanced = null;
  if (!a || Date.now() - a.at > 30_000) return false;
  const here = activeKey.peek();
  if (a.to ? here !== a.to : !isInboxView()) return false;
  // Nor once they acted there, or picked another: that was lost (e, z, e on the next bundle, QA 2026-12-23, Q309).
  if (pendingKey() || owesHere()) return false;
  wentBack++;
  dbg('undo: back to the bundle cleared', a.from.key);
  go(searchHash(a.from.query));
  if (snapshotUp()) riseSnapshot();
  for (const fn of backListeners) fn(a.from.key);
  return true;
}
/** Counts those: a clear waiting for the bundle it went on to need not wait. */
let wentBack = 0;
let untickTimer: ReturnType<typeof setInterval> | undefined;

/**
 * Gmail's Undo of a bundle clear brings the rows back still ticked from our
 * select-all, so the bundle would show up fully selected. Called on Undo:
 * the next time that bundle's rows are on screen, untick them out of sight.
 */
export function untickOnReturn() {
  if (!lastClear.key || Date.now() - lastClear.at > 30_000) return;
  const key = lastClear.key;
  const end = Date.now() + 60_000;
  const stop = () => {
    clearInterval(untickTimer);
    untickTimer = undefined;
  };
  stop();
  untickTimer = setInterval(() => {
    if (Date.now() > end) return stop();
    if (busy || activeKey.peek() !== key || emailOpen() || listLoading()) return;
    const rows = visibleRows();
    if (!rows.length) return;
    stop();
    if (!rows.every(checked)) return;
    document.body.classList.add(UNTICK);
    sendPageKey('*', 'Digit8', 56, true);
    sendPageKey('n', 'KeyN', 78);
    void until(() => !visibleRows().some(checked), 1500).then(() => document.body.classList.remove(UNTICK));
    dbg('untick after undo', key);
  }, 40);
}

export interface ArchiveResult {
  archived: number;
  /** The bundle had a full page: more may be left on the next one. */
  more: boolean;
  next: Bundle | null;
}

export type ClearAction = 'archive' | 'delete';

export interface ClearOpts {
  /** Told the next bundle as soon as Gmail has taken the key, before its list loads. */
  onNext?: (next: Bundle | null) => void;
}

/** Archive every conversation in the bundle (Gmail's e). */
export const archiveBundle = (b: Bundle, opts: ClearOpts = {}) => clearBundle(b, 'archive', opts);
/** Move every conversation in the bundle to Trash (Gmail's #). Undo works the same. */
export const deleteBundle = (b: Bundle, opts: ClearOpts = {}) => clearBundle(b, 'delete', opts);

const noteText = (b: Bundle, how: ClearAction) => `${b.name} ${how === 'delete' ? 'moved to Trash' : 'archived'}`;

/*
 * e (or d) on a bundle whose rows are still our snapshot (right after the
 * previous bundle was cleared, Gmail takes ~1.3s to bring the next list). The
 * rows go now, with the note, so the key answers at once; Gmail's part runs
 * when its list is in (clearBundle's queue).
 */
let previewed: string | null = null;
let previewTimer: ReturnType<typeof setTimeout> | undefined;
export function previewClear(b: Bundle, how: ClearAction) {
  if (b.kind === 'home') return;
  installStyle();
  previewed = b.key;
  settleSnapshot();
  document.body.classList.add(OUT);
  showNote(noteText(b, how));
  // Never leave a list hidden: if the clear hasn't started by now, it won't.
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (previewed === b.key && !busy) cancelPreview();
  }, 10_000);
}
/** The replayed key didn't clear the bundle after all: show its rows again. */
export function cancelPreview() {
  if (!previewed) return;
  previewed = null;
  rowsIn();
}
/** The key for it has run: if it cleared nothing, the rows show again. */
export function endPreview() {
  if (!clears) cancelPreview();
}
// Another bundle picked meanwhile: its list is not the one that goes.
heldView.subscribe((h) => {
  if (previewed && h && h.key !== previewed) cancelPreview();
  // Its copy shows as it is: the rows going out are the other bundle's.
  if (sending && h && h.key !== sending) queueMicrotask(() => snapshotUp() && handOffToSnapshot());
});
let wasActive: string | null = null;
/** The address the bundle was seen at last. */
let lastHash = '';
activeKey.subscribe((k) => {
  if (previewed && wasActive === previewed && k !== previewed) cancelPreview();
  const from = pickedHere() ?? (location.hash === lastHash ? wasActive : null);
  wasActive = k;
  if (k === null && from && listActedAt > Date.now() - 15_000) void leaveEmptied(from);
});

/*
 * One bundle at a time. A clear asked for while another runs (the replayed
 * key, when the next bundle's list arrives a moment before the previous clear
 * has finished) waits its turn instead of being dropped: it was dropped, and
 * the user's Shift+E on the next bundle did nothing (QA 2026-12-13). It runs
 * only if its bundle is still the one on screen.
 */
let queue: Promise<unknown> = Promise.resolve();
/** Clears running or waiting. */
let clears = 0;

/**
 * The bundle after `key` in `order` (the order as the user saw it) that still
 * has mail; past the bottom, the nearest one above it (advanceOrder).
 */
function nextBundle(order: string[], key: string): Bundle | null {
  const now = bundles.peek();
  const after = advanceOrder(order, order.indexOf(key));
  for (const k of after) {
    const c = now.find((x) => x.key === k);
    if (c && c.kind !== 'home' && !c.done && c.total > 0) return c;
  }
  return null;
}

/**
 * The bundle's last conversation was archived from its open email (no
 * split): the bundle is done, go on to the next one, as an e on its last
 * row does (archiveBundle). Gmail has already archived it: no keys here.
 * `order`: the bundles as they were before, for one that may be out of the
 * panel by now.
 */
export function moveOnFrom(b: Bundle, order = bundles.peek().map((x) => x.key)) {
  if (busy || b.kind === 'home' || !prefs.peek().autoAdvance) return dbg('last of bundle: not moving on', busy, b.kind);
  leaving.value = { bundle: { ...b, done: true }, index: order.indexOf(b.key), at: Date.now() };
  const next = nextBundle(order, b.key);
  dbg('bundle emptied, next:', next?.key ?? 'inbox');
  advanced = { from: b, to: next?.key ?? null, at: Date.now() }; // z comes back here (backToCleared)
  go(next ? searchHash(next.query) : '#inbox');
  // Focus went with the last row: on to Gmail's cursor in the new list, or the next ↓ is Gmail's (its sidebar).
  const there = () => (next ? activeKey.peek() === next.key : isInboxView());
  void until(() => there() && !listLoading() && visibleRows().length > 0, 4000).then((ok) => {
    if (!ok || !there() || emailOpen() || !onPage(document.activeElement)) return;
    const rows = visibleRows();
    (rows.find((r) => r.classList.contains('btb')) ?? rows[0])?.focus({ preventScroll: true });
  });
}

/*
 * The bundle on screen. Its last counted email gone, it leaves the panel, while Gmail's list can still show one
 * more (No label: an email with a label on some of its messages). e on that one stayed on Gmail's empty list,
 * nothing lit (QA 2026-12-23, Q310).
 */
const wasHere = new Map<string, Bundle>();
/** Every bundle the panel has had. */
const known = new Map<string, Bundle>();
effect(() => bundles.value.forEach((b) => known.set(b.key, b)));
/*
 * A bundle clicked while its last email was still on its way out (or went out with another label's bundle): its
 * list came empty, it left the panel, nothing was lit, and we stood there (QA 2026-12-23, Q318).
 */
async function leaveEmptied(key: string) {
  const b = known.get(key);
  if (!b || b.kind === 'home') return;
  const hash = location.hash;
  const mine = movingOn;
  const off = () => mine !== movingOn || busy || location.hash !== hash || !!pendingKey() || activeKey.peek() !== null || emailOpen();
  if (!(await until(() => off() || (!snapshotUp() && !listLoading() && !visibleRows().length && emptyListShown()), 4000)) || off()) return;
  await wait(300); // an Undo, or Gmail drawing the list again
  if (!off() && !snapshotUp() && !visibleRows().length && emptyListShown()) moveOnFrom(b);
}
effect(() => {
  const b = bundles.value.find((x) => x.key === activeKey.value);
  if (b) wasHere.set(b.key, b);
  if (b) lastHash = location.hash;
});
export function bundleHere(): Bundle | undefined {
  const key = activeKey.peek();
  const was = key ? wasHere.get(key) : undefined;
  return bundles.peek().find((x) => x.key === key) ?? (was && { ...was, total: 0, unread: 0 });
}

/**
 * The user's own action takes out every row on screen (all ticked, or the
 * last one): once Gmail's list is empty, go on as after a clear. Left there,
 * the bundle was gone from the panel with nothing lit and focus on nothing,
 * and the next ↓ ↑ went to Gmail, which slid its own sidebar out over ours
 * (Jay 2026-12-22, Q167). Null when there is nothing to move on from.
 */
export function emptying(rows: number): (() => void) | null {
  const b = bundleHere();
  // Those on their way out already go too (e e on the last two: the second was not seen as the last, Q296).
  const all = visibleRows(), out = all.filter((r) => isOut(r)).length;
  const left = new Set(justLeft());
  const uncounted = inboxRows.peek().filter((r) => left.has(r.id ?? null)).length;
  // More of it on the next page: Gmail fills the list again.
  if (!b || b.kind === 'home' || rows < all.length - out || b.total > rows + out + uncounted) return null;
  const order = bundles.peek().map((x) => x.key);
  const hash = location.hash;
  return () => {
    if (!pickedElse(b.key) && (location.hash === hash || searchedAgain(b.key))) moveOnFrom(b, order);
  };
}

/** Waiting to go on from a bundle whose last emails are leaving; counted up, the one before is off. */
let movingOn = 0;
/** z meanwhile: they come back, so we stay (Q297). */
export function stayOnBundle() {
  movingOn++;
  noteGoingEmpty(null);
}

/**
 * e or d on one of several, and the others left Gmail's list by themselves (No label, a label just
 * filled in on the other one): we stood on the empty list, nothing lit (QA 2026-12-23, Q310).
 */
export function moveOnIfNoneLeft() {
  const b = bundleHere();
  if (!prefs.peek().autoAdvance || !b || b.kind === 'home') return;
  const order = bundles.peek().map((x) => x.key);
  const hash = location.hash;
  const mine = movingOn;
  const look = (n: number) => {
    if (mine !== movingOn || location.hash !== hash || pendingKey()) return;
    if (!emailOpen() && !snapshotUp() && !listLoading() && !visibleRows().length && emptyListShown()) return moveOnFrom(b, order);
    if (n < 3) setTimeout(() => look(n + 1), 900);
  };
  setTimeout(() => look(0), 900);
}

/** The rows' conversations, as Gmail names them. */
const idsOf = (rows: Element[]) => rows.map((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')).filter((id): id is string => !!id);

/**
 * The bundle's last email leaves from the pane (e, d, its toolbar). Gmail has no next one to show:
 * its empty list stood there with the archived email still beside it, for good (live 2026-12-23,
 * 3 of 3, Q297). On to the next bundle as soon as Gmail offers its Undo, not once its list is
 * empty (~1-2s more). `leave` takes the row out; false: not the last one, nothing done.
 */
export function moveOnFromOpen(row: HTMLElement, leave: () => void): boolean {
  const go = emptying(1);
  if (!go) return false;
  const key = activeKey.peek()!;
  const ids = [...new Set([...idsOf([row]), ...idsOf(visibleRows())])];
  const mine = ++movingOn;
  leave();
  noteGoingEmpty(key);
  void new Promise((r) => setTimeout(r, LAST_OUT_MS)).then(async () => {
    const offered = undoOnItsWay();
    if (offered) await until(() => mine !== movingOn || offered(), 2500);
    if (mine !== movingOn) return;
    noteGoingEmpty(null);
    // Gmail did not take it (offline): it is back.
    if (row.isConnected && !isOut(row)) return;
    markArchived(key, ids);
    go();
  });
  return true;
}
/** The row's own way out, and the email's fade in the pane. */
const LAST_OUT_MS = 260;

/** As above, for an action Gmail carries out by itself: the rows slide out now, as on e (Gmail keeps them up to ~1s). `leave`: they go another way. */
export function moveOnOnceEmpty(rows: HTMLElement[], leave?: () => void) {
  const go = emptying(rows.length);
  if (!go) return leave?.();
  const key = activeKey.peek()!;
  const ids = idsOf([...new Set([...rows, ...visibleRows()])]);
  if (leave) leave();
  else slideOut(rows, true);
  const mine = ++movingOn;
  noteGoingEmpty(key);
  void until(() => mine !== movingOn || (!visibleRows().length && !listLoading()), 5000).then(async (ok) => {
    // Gone to another list before Gmail offers its Undo, it never does, and z did nothing (as Q169).
    const offered = ok ? undoOnItsWay() : null;
    if (offered) await until(() => mine !== movingOn || offered(), 1000);
    if (mine !== movingOn) return;
    noteGoingEmpty(null);
    if (!ok || emailOpen()) return;
    /*
     * We leave before a read of the emptied list notes them gone. Unnoted, the
     * panel kept counting them, and z was taken for the Undo of a label change
     * made before: the label went back on for us alone, and the bundle never
     * came back (live 2026-12-22, Q179).
     */
    markArchived(key, ids);
    go();
  });
}

function clearBundle(b: Bundle, how: ClearAction, opts: ClearOpts = {}): Promise<ArchiveResult | null> {
  if (b.kind === 'home') return Promise.resolve(null);
  const waited = busy;
  // The bundle on screen is still our snapshot, or waits for a clear to end:
  // answer now on screen (the user sees which bundle that is: heldView first).
  const onScreen = heldView.peek()?.key ?? keyForHash();
  if ((waited || snapshotUp()) && onScreen === b.key && previewed !== b.key) previewClear(b, how);
  const run = queue.then(() => {
    if (waited && activeKey.peek() !== b.key) {
      if (previewed === b.key) cancelPreview();
      return null;
    }
    return clearNow(b, how, opts);
  });
  clears++;
  queue = run.catch(() => null).finally(() => clears--);
  return run;
}

async function clearNow(b: Bundle, how: ClearAction, opts: ClearOpts = {}): Promise<ArchiveResult | null> {
  if (busy) return null;
  busy = true;
  const wasPreviewed = previewed === b.key;
  previewed = null;
  sending = null;
  try {
    // The order as the user sees it now, to find "the next one" afterwards.
    const order = bundles.peek().map((x) => x.key);

    if (activeKey.peek() !== b.key) go(searchHash(b.query));
    // In full view Gmail hides the list while an email is open: no rows show
    // until it closes (live check 2026-12-12: Shift+E there did nothing).
    const ready = await until(() => activeKey.peek() === b.key && !listLoading() && (visibleRows().length > 0 || emailOpen()), 6000);
    if (!ready) {
      if (wasPreviewed) rowsIn();
      return null;
    }
    if (emailOpen()) {
      sendPageKey('u', 'KeyU', 85, false, 'body');
      await until(() => !emailOpen(), 1500);
      if (!(await until(() => visibleRows().length > 0, 3000))) {
        if (wasPreviewed) rowsIn();
        return null;
      }
    }
    sending = b.key;
    const rows = visibleRows();
    const n = rows.length;
    // Gmail's keys go to the focused list; start from a clean selection.
    (rows.find((r) => r.classList.contains('btb')) ?? rows[0])?.focus({ preventScroll: true });
    const index = bundles.peek().findIndex((x) => x.key === b.key);
    // Select while the rows slide out: they are already fading, so Gmail's
    // ticks never show, and the wait for select-all overlaps the motion.
    const out = rowsOut(rows);
    // Gmail's toolbar keeps its look while every row is ticked for Gmail (Jay 2026-12-17).
    if (!rows.some(checked)) {
      let seen = false;
      holdToolbarUntil(() => {
        const t = visibleRows().some(checked);
        if (t) seen = true;
        return seen ? !t : !busy;
      }, 8000);
    }
    /*
     * Rows on their way out for something else are still in Gmail's list, hidden: select all ticks those too.
     * l, a label in No label, then e on the last one there: the email just labelled was archived with it
     * (QA 2026-12-23, Q321).
     */
    const hidden = () => ([...(rows.find((r) => r.isConnected)?.parentElement?.children ?? [])] as HTMLElement[]).filter((r) => r.matches('tr.zA') && !rows.includes(r) && !visibleRows().includes(r));
    if ([...rows, ...hidden()].some(checked)) {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('n', 'KeyN', 78);
      await until(() => ![...visibleRows(), ...hidden()].some(checked), 1000);
    }
    if (hidden().length) {
      dbg('clear:', hidden().length, 'other rows still in Gmail’s list, not ticked');
      for (const r of visibleRows()) pressBox(r);
    } else {
      sendPageKey('*', 'Digit8', 56, true);
      sendPageKey('a', 'KeyA', 65);
    }
    if (!(await until(() => visibleRows().length > 0 && visibleRows().every(checked), 1500))) {
      dbg('archive bundle: select all did not take');
      await out;
      rowsIn();
      return null;
    }
    const ids = readVisibleRows().map((r) => r.id).filter((x): x is string => !!x);
    const toastBefore = undoToast();
    const undosBefore = undos;
    sent = ids;
    clearingNow.of = { bundle: b, index, ids };
    if (how === 'delete') sendPageKey('#', 'Digit3', 51, true);
    else sendPageKey('e', 'KeyE', 69);
    showNote(noteText(b, how));
    // One page is the whole bundle: move on as soon as Gmail has taken the
    // key (its Undo toast shows in ~30ms) rather than waiting for the list
    // to empty. With more pages, wait and see what is left.
    const whole = n < 50;
    const taken = () => visibleRows().length < n || (undoToast() !== '' && undoToast() !== toastBefore);
    await until(whole ? taken : () => visibleRows().length < n, whole ? 250 : 4000);
    await out;
    if (undoBusy()) await until(() => !undoBusy(), 4000);
    sending = null;
    clearingNow.of = null;
    if (undos !== undosBefore) {
      dbg('clear: undone meanwhile, stays on', b.key);
      hideNote();
      if (!snapshotUp()) rowsIn();
      else handOffToSnapshot();
      return null;
    }
    dbg(how, 'bundle', b.key, n);
    lastClear = { key: b.key, at: Date.now() };

    const left = whole ? 0 : visibleRows().length;
    if (whole) markArchived(b.key, ids);
    let next: Bundle | null = null;
    if (pickedElse(b.key)) {
      dbg('clear: another bundle was picked meanwhile', pendingKey());
      advanced = null;
      if (snapshotUp()) handOffToSnapshot();
      else rowsIn();
      readSoon();
      return { archived: n - left, more: n >= 50, next };
    }
    if (left === 0) leaving.value = { bundle: { ...b, done: true }, index, at: Date.now() };
    if (left === 0 && prefs.peek().autoAdvance) {
      next = nextBundle(order, b.key);
      const target = next;
      advanced = { from: b, to: target?.key ?? null, at: Date.now() };
      opts.onNext?.(target);
      go(target ? searchHash(target.query) : '#inbox');
      const snap = snapshotUp();
      if (snap) handOffToSnapshot();
      const back = wentBack;
      // Keep the old list hidden until the next one is on screen.
      await until(() => back !== wentBack || pickedElse(target?.key) || !listLoading() && (target ? activeKey.peek() === target.key : true) && visibleRows().length > 0, 3000);
      if (snap) {
        // Undone: the copy of the bundle cleared is up, and goes by itself. (Waited out, an e there meanwhile did not move on, Q310.)
        // Another bundle clicked since: that copy is not ours to take down (the list of this one showed for a frame, Q316).
        if ((back !== wentBack || pickedElse(target?.key) || (snapshotUp() && heldView.peek() && heldView.peek()!.key !== target?.key)) && snapshotUp()) return { archived: n - left, more: n >= 50, next };
        endHandOff();
        return { archived: n - left, more: n >= 50, next };
      }
    }
    rowsIn();
    return { archived: n - left, more: n >= 50, next };
  } finally {
    busy = false;
    sent = [];
    sending = null;
    clearingNow.of = null;
  }
}
