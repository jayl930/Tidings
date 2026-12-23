/**
 * Right split, an email open: ↓ / ↑ read the next / previous email in the
 * pane, and the pane stays (Jay 2026-12-16, option A; it used to take ← ↓ →,
 * with the pane closing and opening each time). Gmail's own j / k open the
 * email; this adds the motion Jay picked (option 2, "살짝 올라옴"):
 * - the list cursor glides to its new row (150ms),
 * - the email on screen fades out moving up 10px (110ms), and the next one
 *   rises in from 18px below (220ms). ↑ runs the other way.
 * Quick presses (key repeat, or under 150ms apart) skip the motion: Gmail
 * swaps the emails as fast as it can and only the cursor moves.
 * Past the first or last row, the email gives a small bounce instead.
 */
import { CURSOR_GLIDING, DARK, IN_BUNDLE } from './skin';
import { SEL, visibleRows } from './selectors';
import { notePick, splitPane } from './reader';
import { stepCursor } from './cursor';
import { actsOverEmailNow } from './readTop';
import { afterPaint, inAMoment } from '../keys/afterPaint';
import { dbg } from '../debug';
import { freezePane, frozenContent, paneCover, paneFrozen, unfreezePane } from './paneFreeze';

const EASE = 'cubic-bezier(.2,0,0,1)';
export const QUICK_MS = 150;
const GLIDE_MS = 150;
const OUT_MS = 110;
const IN_MS = 220;

function reduced(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cursorRow(): HTMLElement | null {
  return visibleRows().find((r) => r.matches(SEL.cursorRow.join(','))) ?? null;
}

/** The open email's id (its subject's thread id), or its subject text. */
function shownEmail(pane: HTMLElement): string | null {
  const h = pane.querySelector<HTMLElement>('h2.hP');
  if (!h) return null;
  return h.dataset.threadPermId ?? h.textContent ?? '';
}

/** What moves in the pane: its content, never the pane itself (its scrollbar stays put). */
function content(pane: HTMLElement): HTMLElement | null {
  return pane.firstElementChild as HTMLElement | null;
}

/**
 * Move the email and, when they sit over it on the toolbar line, its actions
 * with it, so the two go as one. The actions already carry a transform (they
 * follow the email's scroll), so they move with `translate`, which adds to it.
 */
function moveEmail(pane: HTMLElement, frames: { opacity?: number; y?: number }[], opts: KeyframeAnimationOptions): Animation[] {
  const c = content(pane);
  const out: Animation[] = [];
  if (c) out.push(c.animate(frames.map((f) => ({ ...(f.opacity !== undefined && { opacity: f.opacity }), transform: f.y ? `translateY(${f.y}px)` : 'none' })), opts));
  for (const a of actsOverEmailNow()) {
    out.push(a.animate(frames.map((f) => ({ ...(f.opacity !== undefined && { opacity: f.opacity }), translate: f.y ? `0 ${f.y}px` : '0 0' })), opts));
  }
  return out;
}

let lastStep = -Infinity;
let swap: { pane: HTMLElement; from: string | null; dir: 1 | -1; out: Animation[] | null; stop: () => void } | null = null;
/*
 * Quick ↓ ↓ ↓ (or a held ↓) skip the motion. When the keys stop, Gmail
 * empties the pane for ~110-170ms before the last email shows: the pane
 * flashed white (QA 2026-12-18, Q23). The email on screen stays, as a
 * still copy, until the next one is in. Only a copy this file put up.
 */
let held = 0;

function holdShown() {
  if (held || paneFrozen()) return;
  held = freezePane(2500) ? paneCover() : 0;
}

function releaseShown() {
  if (!held) return;
  // z meanwhile: the copy up now is of the email coming back, and stays (Q210).
  unfreezePane(held);
  held = 0;
}

/** We sent Gmail a j / k and the next email is not in the pane yet. */
export function swapping(): boolean {
  return swap !== null;
}

/** The email is being closed: stop waiting for the next one. `leaving`: for another list. */
export function stopStep(leaving = false) {
  endSwap(false, leaving);
}

/*
 * On to another list, Gmail keeps the email that has faded out in its pane for ~50-70ms more:
 * it flashed back at full strength (last email of a bundle, e: live 2026-12-23, 3 of 3, Q305).
 * It stays faded until the pane is gone or shows another one.
 */
function fadedTillGone(pane: HTMLElement, from: string | null, out: Animation[]) {
  const until = performance.now() + 1500;
  const look = () => {
    if (swap || shownEmail(pane) !== from || !pane.checkVisibility() || performance.now() > until) return out.forEach((a) => a.cancel());
    requestAnimationFrame(look);
  };
  look();
}

function endSwap(late = false, leaving = false) {
  if (!swap) return;
  const { pane, from, out } = swap;
  swap.stop();
  swap = null;
  if (leaving && out) fadedTillGone(pane, from, out);
  else out?.forEach((a) => a.cancel());
  releaseShown();
  // No other email came: the one on screen comes back softly, no pop.
  if (late && out && shownEmail(pane) === from) moveEmail(pane, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
}

/** Next (1) or previous (-1) email. Returns false when there is no email open in the split pane. */
export function stepEmail(dir: 1 | -1, repeat: boolean): boolean {
  const pane = splitPane();
  // Between two emails Gmail empties the pane for ~50-150ms: a ↓ then is still ours.
  if (!pane || (!pane.querySelector('h2.hP') && !swapping())) return false;
  const now = performance.now();
  const quick = repeat || now - lastStep < QUICK_MS || reduced();
  lastStep = now;
  const rows = visibleRows();
  const from = cursorRow();
  const i = from ? rows.indexOf(from) : -1;
  if (i >= 0 && (i + dir < 0 || i + dir >= rows.length)) {
    if (!quick) bounce(pane, dir);
    return true;
  }
  // An email is on its way: the pane stays up while Gmail swaps them.
  notePick();
  const go = swapMotion(pane, dir, quick, 2500);
  const step = () => {
    stepCursor(dir);
    go();
  };
  if (quick) return step(), true;
  // The motion is on screen first: Gmail has the page to itself over the key (Q276).
  const to = rows.filter((r) => r === from || r.dataset.gbOut === undefined);
  if (from) glideCursor(from, to[to.indexOf(from) + dir]);
  afterPaint(step);
  return true;
}

/*
 * Home reading: ↓ ↑ go in Home's section order (lib/home/view homeStep sends
 * Gmail as many j / k as that takes). It sent them with no motion: Gmail
 * emptied the pane for ~50ms and the next email popped in (live 2026-12-21,
 * Q144). The same motion as a bundle's. `plan` says, sending nothing,
 * whether the cursor moves ('stay' at the first or last row shown; false:
 * not Home's to take). `send` sends the keys.
 */
export function stepEmailWith(dir: 1 | -1, repeat: boolean, plan: () => false | 'stay' | 'moved', send: () => void): boolean {
  const pane = splitPane();
  if (!pane || (!pane.querySelector('h2.hP') && !swapping())) return false;
  const r = plan();
  if (!r) return false;
  const now = performance.now();
  const quick = repeat || now - lastStep < QUICK_MS || reduced();
  lastStep = now;
  if (r === 'stay') {
    if (!quick) bounce(pane, dir);
    return true;
  }
  notePick();
  const from = cursorRow();
  const go = swapMotion(pane, dir, quick, 2500);
  const step = () => {
    send();
    go();
    if (from && !quick) glideCursor(from);
  };
  if (quick) step();
  else afterPaint(step);
  return true;
}

/**
 * e or d on the open email: Gmail archives it and shows the next one in the
 * pane by itself (live 2026-12-16). The same motion as ↓ goes with it.
 */
export function followNext(dir: 1 | -1 = 1, glide = true) {
  const pane = splitPane();
  if (!pane || !pane.querySelector('h2.hP') || reduced()) return;
  const from = cursorRow();
  swapMotion(pane, dir, false, 1200)();
  if (from && glide) glideCursor(from);
}

/** The list row of the email open in the split pane, or null. */
export function openEmailRow(): HTMLElement | null {
  const id = splitPane()?.querySelector<HTMLElement>('h2.hP')?.dataset.threadPermId;
  if (!id) return null;
  const sel = `[data-thread-id="#${CSS.escape(id)}"]`;
  return (visibleRows().find((r) => r.querySelector(sel)) as HTMLElement | undefined) ?? null;
}

/**
 * The email on screen leaves; the next one Gmail puts in the pane rises in.
 * Call the returned function once the key that swaps them has been sent.
 */
function swapMotion(pane: HTMLElement, dir: 1 | -1, quick: boolean, wait: number): () => void {
  // A quick step keeps a copy already up across into the next one.
  const keep = quick ? held : 0;
  if (keep) held = 0;
  endSwap();
  held = keep;
  if (quick) holdShown();
  const out = quick ? null : moveEmail(pane,
    [{ opacity: 1 }, { opacity: 0, y: -dir * 10 }],
    { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' },
  );
  if (out) {
    // Gmail can empty the pane before the email has faded out (under load, the
    // next frame came after it had): it vanished at once and the pane sat blank
    // (CI read-next). A still copy fades out in its place, and goes once the next one is in.
    holdShown();
    const c = frozenContent();
    if (c) out.push(c.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-dir * 10}px)` }], { duration: OUT_MS, easing: 'ease-in', fill: 'forwards' }));
  }
  const fromId = shownEmail(pane);
  return () => {
    // Watch for the next email; it rises in. Gmail's fetch can take a while for mail it hadn't loaded.
    const mo = new MutationObserver(() => arrived());
    const timer = setTimeout(() => endSwap(true), wait);
    const settled = setInterval(() => backOn(), 100);
    const current = { pane, from: fromId, dir, out, stop: () => { mo.disconnect(); clearTimeout(timer); clearInterval(settled); } };
    swap = current;
    /** Back on the email that was open as the key came. An archived one's row is out: not that. */
    const isBack = () => {
      const row = fromId ? cursorRow() : null;
      return !!row && row.dataset.gbOut === undefined && !!row.querySelector(`[data-thread-id="#${CSS.escape(fromId!)}"]`);
    };
    /*
     * ↓ and straight back, by ↑ or a click on the row. Gmail loads nothing for
     * the email it still shows, so none "arrives": the pane stood blank, or
     * under its still copy, for the whole wait (Q277). And the one asked for by
     * the ↓ still comes: the cursor on one email, the pane on the next, for good
     * (live 2026-12-22, 5 of 5, Q279). The copy shows the email again at once and
     * stays while that one can come; under it Gmail is asked for the right one.
     */
    let on = 0;
    let asked = false;
    const backOn = () => {
      if (swap !== current || shownEmail(pane) !== fromId || !isBack()) return void (on = 0);
      if (++on === 1 && out) frozenContent()?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
      if (on < 5) return;
      endSwap();
      askIfWrong(pane, fromId!, isBack);
    };
    const arrived = () => {
      if (swap !== current) return;
      const id = shownEmail(pane);
      if (!id) return;
      if (id === fromId) return asked ? endSwap() : undefined;
      if (asked) return;
      if (isBack()) {
        // (Its cursor can come a moment after the email: looked at again.)
        setTimeout(() => {
          if (swap !== current || asked || shownEmail(pane) === fromId) return;
          if (!isBack()) return arrived();
          asked = true;
          askForCursorRow(pane);
        }, 40);
        return;
      }
      endSwap();
      if (quick || !content(pane)) return;
      moveEmail(pane, [{ opacity: 0, y: dir * 18 }, { opacity: 1 }], { duration: IN_MS, easing: EASE });
    };
    mo.observe(pane, { childList: true, subtree: true });
    arrived();
  };
}

/*
 * Gmail has another email in the pane than its cursor is on, and o is that
 * email's key now. One step off the row and back does it (live 4 of 4, with
 * 85-102ms between). The highlight stays on the row meanwhile.
 */
function askForCursorRow(pane: HTMLElement) {
  const rows = visibleRows().filter((r) => r.dataset.gbOut === undefined);
  const row = cursorRow();
  const at = row ? rows.indexOf(row) : -1;
  if (!row || at < 0) return;
  const other = rows.findIndex((r) => r.querySelector(`[data-thread-id="#${CSS.escape(shownEmail(pane) ?? '')}"]`));
  const dir = (other < 0 ? at < rows.length - 1 : other > at) ? 1 : -1;
  if (!rows[at + dir]) return;
  dbg('pane not on the cursor’s email: Gmail opens it');
  notePick();
  glideCursor(row, row);
  stepCursor(dir);
  inAMoment(90, () => stepCursor(-dir as 1 | -1));
}

/** The email of an earlier ↓ can come later still (it had to be fetched). Until the person does something else. */
function askIfWrong(pane: HTMLElement, id: string, isBack: () => boolean) {
  const mo = new MutationObserver(() => {
    const now = shownEmail(pane);
    if (!now || now === id) return;
    stop();
    if (isBack()) askForCursorRow(pane);
  });
  const stop = () => {
    mo.disconnect();
    clearTimeout(timer);
    for (const t of ['keydown', 'pointerdown']) window.removeEventListener(t, input, true);
  };
  const input = (e: Event) => {
    if (e.isTrusted) stop();
  };
  const timer = setTimeout(stop, 3000);
  for (const t of ['keydown', 'pointerdown']) window.addEventListener(t, input, true);
  mo.observe(pane, { childList: true, subtree: true });
}

/** At the first or last row: the email nudges and comes back. */
function bounce(pane: HTMLElement, dir: 1 | -1) {
  moveEmail(pane, [{}, { y: -dir * 10 }, {}], { duration: 260, easing: 'ease-out' });
}

/*
 * The cursor is a row's background (skin.ts, row style B), which can't move.
 * For the glide a copy of it slides under the rows from the old row to the
 * new one, while the new row's own background waits; then the row takes over
 * (its background fades in over the copy, same colour, so nothing shows).
 */
const GLIDING = CURSOR_GLIDING;
const CURSOR_BG = { light: '#eef2f7', dark: '#ffffff1a' };
let glide: { el: HTMLElement; anim: Animation | null; table: HTMLElement; host: HTMLElement; hostWasStatic: boolean } | null = null;

let going: (() => void) | null = null;
/** `next`: another one takes over at once. `off`: the cursor goes elsewhere, and the copy fades on its way. */
function endGlide(next = false, off = false) {
  if (next) going?.();
  if (!glide) return;
  const g = glide;
  glide = null;
  if (off) g.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 100, fill: 'forwards' });
  else g.anim?.cancel();
  for (const t of ['keydown', 'pointerdown']) window.removeEventListener(t, onInput, true);
  const gone = () => {
    if (going === gone) going = null;
    g.el.remove();
    g.table.style.removeProperty('position');
    g.table.style.removeProperty('z-index');
    if (g.hostWasStatic) g.host.style.removeProperty('position');
  };
  if (next) return gone();
  going = gone;
  document.body.classList.remove(GLIDING);
  // The row's background fades in (100ms) over the copy, then the copy goes, and
  // only then the rows' place above it: it hid the new row's text for that long (Q280).
  setTimeout(() => going === gone && gone(), 120);
}

/** The next key or click can take the cursor elsewhere: from here on it is where Gmail has it (↓ ↑: the copy waited on the row below). */
const onInput = (e: Event) => {
  if (e.isTrusted) endGlide(false, true);
};

/** `goal`: where Gmail's cursor will go, when it has not been asked yet. */
export function glideCursor(from: HTMLElement, goal?: HTMLElement) {
  if (reduced() || !document.body.classList.contains(IN_BUNDLE)) return;
  const fromTop = from.offsetTop;
  let tries = 0;
  // Gmail moves its cursor when it handles the key: now, or a frame later.
  const go = () => {
    const to = goal ?? cursorRow();
    if (!to || (to === from && !goal)) {
      if (++tries < 4) requestAnimationFrame(go);
      return;
    }
    const table = to.closest('table') as HTMLElement | null;
    const host = table?.parentElement;
    if (!table || !host || !from.isConnected) return;
    endGlide(true);
    // All the reads first: a read after a change lays the page out again (Q200).
    const hostWasStatic = getComputedStyle(host).position === 'static';
    // Rows are placed from the host, or from what the host itself is placed in while it is static.
    const off = hostWasStatic && table.offsetParent !== host ? { x: host.offsetLeft + host.clientLeft, y: host.offsetTop + host.clientTop } : { x: 0, y: 0 };
    const at = { left: table.offsetLeft - off.x + to.offsetLeft, top: table.offsetTop - off.y + to.offsetTop, width: to.offsetWidth, height: to.offsetHeight };
    const dy = fromTop - to.offsetTop;
    if (hostWasStatic) host.style.position = 'relative';
    const el = document.createElement('div');
    el.className = 'gb-cursor-copy';
    const dark = document.body.classList.contains(DARK);
    el.style.cssText = `position:absolute;pointer-events:none;border-radius:12px;z-index:0;left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px;background:${dark ? CURSOR_BG.dark : CURSOR_BG.light}`;
    // After the table, never before it: Gmail's j / k find the list through
    // the table's place in its parent. With the copy before it, Gmail ignored
    // every j / k sent during the glide (the cursor jumped ~3s later, or the
    // pane stayed blank and then closed: live 2026-12-16). The table sits
    // above the copy by z-index as long as it is there, so it shows under the rows.
    table.style.position = 'relative';
    table.style.zIndex = '1';
    host.append(el);
    document.body.classList.add(GLIDING);
    const anim = el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: EASE });
    const mine = { el, anim, table, host, hostWasStatic };
    glide = mine;
    for (const t of ['keydown', 'pointerdown']) window.addEventListener(t, onInput, true);
    const until = performance.now() + 800;
    const land = () => {
      if (glide !== mine) return;
      // Not before Gmail's cursor is there: the old row lit up again.
      if (goal && cursorRow() !== goal && performance.now() < until) return void requestAnimationFrame(land);
      endGlide();
    };
    void anim.finished.then(land, () => {});
  };
  go();
}

/** Space / Shift+Space in the open email: a page down or up, smoothly. */
export function pageEmail(dir: 1 | -1): boolean {
  const pane = splitPane();
  if (!pane || !pane.querySelector('h2.hP')) return false;
  const step = Math.max(80, pane.clientHeight - 80);
  pane.scrollBy({ top: dir * step, behavior: reduced() ? 'auto' : 'smooth' });
  return true;
}
