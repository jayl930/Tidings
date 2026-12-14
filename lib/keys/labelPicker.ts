/*
 * l on a mail row (or an open email): our label picker (Jay's pick B,
 * 2026-12-14). Gmail's own label menu needs a ticked row, sits under the
 * toolbar and closes after every click; ours opens on the row under the
 * cursor and stays open while you add and remove labels.
 *
 * Gmail still does the work, out of sight. Verified on real Gmail
 * 2026-12-14: with the row ticked, l opens Gmail's menu (body > div.J-M,
 * every label as [role=menuitemcheckbox] with title = full path and
 * aria-checked, filter box input.bqf) in ~12ms; a click on an item applies
 * at once (toast "Conversation added to …") and closes the menu; the menu
 * stays open when focus moves to another field.
 */
import { signal } from '@preact/signals';
import { emailOpen } from '../gmail-dom/reader';
import { visibleRows } from '../gmail-dom/selectors';
import { sendPageKey } from '../probe/observe';
import { bundles, inboxRows } from '../state';
import { dbg } from '../debug';

export type Check = 'on' | 'off' | 'some';
export interface PickLabel {
  /** Full path, as Gmail names it (Projects/Atlas). */
  name: string;
  /** Now. */
  state: Check;
  /** When the picker opened: decides the section, so rows never jump while you work. */
  was: Check;
  color: string;
  /** A change is on its way to Gmail. */
  pending?: boolean;
  failed?: boolean;
}
export interface PickerState {
  subject: string;
  from: string;
  /** null while Gmail's list of labels is being read. */
  labels: PickLabel[] | null;
  /** More than one conversation (ticked rows). */
  many: number;
  error?: string;
}

export const picker = signal<PickerState | null>(null);

const BODY = 'gb-lp';
const STYLE_ID = 'gb-lp-style';
function installStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  // Gmail's own menu and its toasts do their work unseen while ours is open.
  s.textContent = `
    body.${BODY} > div[role="menu"].J-M { opacity: 0 !important; pointer-events: none !important; }
    body.${BODY} div[role="alert"] { visibility: hidden !important; }
  `;
  document.head.append(s);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ok()) return true;
    await wait(15);
  }
  return ok();
}
function press(el: HTMLElement) {
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}
const checkbox = (r: HTMLElement) => r.querySelector<HTMLElement>('[role="checkbox"]');
const ticked = (r: HTMLElement) => checkbox(r)?.getAttribute('aria-checked') === 'true';
const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].filter((e) => e.offsetParent !== null);
const menuOpen = () => items().length > 0;
const menuItem = (name: string) => items().find((e) => e.getAttribute('title') === name);
const filterBox = () => document.querySelector<HTMLInputElement>('body > div[role="menu"].J-M input.bqf');
const checkOf = (el: HTMLElement): Check => {
  const a = el.getAttribute('aria-checked');
  return a === 'true' ? 'on' : a === 'mixed' ? 'some' : 'off';
};

let tickedByUs: HTMLElement | null = null;
let returnTo: HTMLElement | null = null;
let focusInput: (() => void) | null = null;
/** The picker's input registers here, so focus can come back to it after Gmail's menu took it. */
export function registerPickerInput(fn: (() => void) | null) {
  focusInput = fn;
}

function colors(): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of inboxRows.peek()) for (const [l, c] of Object.entries(r.labelColors)) if (c && !m.has(l)) m.set(l, c);
  for (const b of bundles.peek()) if (b.label && b.color) m.set(b.label, b.color);
  return m;
}

async function openGmailMenu(): Promise<boolean> {
  if (menuOpen()) return true;
  sendPageKey('l', 'KeyL', 76, false, 'body');
  const ok = await until(menuOpen, 1500);
  // Gmail moves focus to its filter box: the user keeps typing in ours.
  focusInput?.();
  return ok;
}

async function closeGmailMenu() {
  if (!menuOpen()) return;
  const box = filterBox();
  if (box) {
    box.focus();
    sendPageKey('Escape', 'Escape', 27, false, 'active');
  }
  await until(() => !menuOpen(), 600);
}

/**
 * Open the picker for the row under the cursor, the ticked rows, or the
 * open email. Returns false when there is nothing to label.
 */
export function openLabelPicker(row: HTMLElement | null): boolean {
  if (picker.peek()) return true;
  const open = emailOpen();
  const tickedRows = visibleRows().filter(ticked);
  if (!open && !row && !tickedRows.length) return false;
  installStyle();
  document.body.classList.add(BODY);
  returnTo = (document.activeElement as HTMLElement | null) ?? null;
  const target = open ? null : tickedRows.length ? null : row;
  const subj = open
    ? (document.querySelector<HTMLElement>('div[role="main"] h2.hP')?.textContent ?? '').trim()
    : tickedRows.length > 1
      ? ''
      : ((target ?? tickedRows[0])?.querySelector('.bog, .y6')?.textContent ?? '').trim();
  const from = open || tickedRows.length > 1 ? '' : ((target ?? tickedRows[0])?.querySelector('.yW [email], .yX [email], [email]')?.getAttribute('name') ?? '').trim();
  picker.value = { subject: subj, from, labels: null, many: open ? 1 : Math.max(1, tickedRows.length) };
  void (async () => {
    if (target && !ticked(target)) {
      const c = checkbox(target);
      if (c) press(c);
      tickedByUs = target;
    }
    const ok = await openGmailMenu();
    if (!picker.peek()) return;
    if (!ok) {
      picker.value = { ...picker.peek()!, labels: [], error: 'Gmail’s label menu didn’t open. Try again.' };
      return;
    }
    const col = colors();
    const labels = items().map((el) => {
      const name = el.getAttribute('title') ?? el.textContent?.trim() ?? '';
      const st = checkOf(el);
      return { name, state: st, was: st, color: col.get(name) ?? '' };
    });
    dbg('label picker', labels.length, 'labels');
    picker.value = { ...picker.peek()!, labels };
  })();
  return true;
}

let queue: Promise<unknown> = Promise.resolve();
function update(name: string, fn: (l: PickLabel) => PickLabel) {
  const p = picker.peek();
  if (!p?.labels) return;
  picker.value = { ...p, labels: p.labels.map((l) => (l.name === name ? fn(l) : l)) };
}

/** Add or take off one label. Shows at once; Gmail applies it in the background, one at a time. */
export function toggleLabel(name: string) {
  const p = picker.peek();
  const l = p?.labels?.find((x) => x.name === name);
  if (!p || !l) return;
  const want: Check = l.state === 'on' ? 'off' : 'on';
  update(name, (x) => ({ ...x, state: want, pending: true, failed: false }));
  queue = queue.then(async () => {
    if (!picker.peek()) return;
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      if (!(await openGmailMenu())) continue;
      let item = menuItem(name);
      if (!item) {
        const box = filterBox();
        if (box) {
          box.value = name;
          box.dispatchEvent(new Event('input', { bubbles: true }));
          await until(() => !!menuItem(name), 800);
          item = menuItem(name);
        }
      }
      if (!item) break;
      if (checkOf(item) === want) {
        ok = true;
        break;
      }
      press(item);
      // One conversation: Gmail applies the click and closes its menu.
      // Several ticked: it waits for its Apply button.
      await until(() => !menuOpen() || !!applyButton(), 800);
      const apply = applyButton();
      if (apply) press(apply);
      ok = await until(() => !menuOpen(), 1200);
    }
    focusInput?.();
    dbg('label picker', name, want, ok ? 'done' : 'FAILED');
    update(name, (x) => ({ ...x, pending: false, failed: !ok, state: ok ? want : x.was }));
  });
}

function applyButton(): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>('body > div[role="menu"].J-M [role="menuitem"]')].find(
      (e) => e.offsetParent !== null && /^apply$/i.test(e.textContent?.trim() ?? ''),
    ) ?? null
  );
}

/** Close the picker. Waits for changes on their way, then gives Gmail its list back as it was. */
export async function closeLabelPicker() {
  if (!picker.peek()) return;
  picker.value = null;
  await queue;
  await closeGmailMenu();
  if (tickedByUs && ticked(tickedByUs)) {
    const c = checkbox(tickedByUs);
    if (c) press(c);
  }
  const row = tickedByUs;
  tickedByUs = null;
  // Gmail's last toast (with its Undo) may show now: the picker is gone.
  document.body.classList.remove(BODY);
  const back = row?.isConnected ? row : returnTo?.isConnected ? returnTo : null;
  back?.focus({ preventScroll: true });
  returnTo = null;
}
