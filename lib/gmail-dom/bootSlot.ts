/**
 * First load: our panel's place and our top-bar button are in Gmail's page
 * from the frame Gmail first draws them, not ~0.3s later when the main
 * script has started. Put in late, the panel pushed Gmail's column 192px
 * right (its empty reading pane and toolbar were already showing) and the
 * button pushed the top bar's buttons 48px (QA 2026-12-17, live 1.0.196).
 *
 * Runs at document_start (entrypoints/gmail-boot.content). A
 * MutationObserver callback runs before the browser paints, so the
 * placeholders go in within the same frame Gmail builds the spot.
 *
 * The slot is the panel's own wrapper, with the width, colour and margin
 * the panel had last time (kept in the page's localStorage by the main
 * script). The main script adopts it (entrypoints/gmail.content), so nothing
 * moves when the panel's rows come in. If the main script never comes, the
 * slot goes after a few seconds: never a stray empty strip.
 */
import { findSlot } from './layout';
import { BOOT_BUTTON_ATTR, installOnOffStyle, makeOnOffButton, onOffAnchor, paintOnOff } from '../../ui/topbar/onOffLook';

const SLOT_KEY = 'gb-slot';
/** Marks the slot the boot script made, for the main script to adopt. */
export const BOOT_SLOT_ATTR = 'data-gb-boot';
/** The gutter Gmail had left of its column before the slot went in (px). */
export const BOOT_GUTTER_ATTR = 'data-gb-gutter';
const GIVE_UP_MS = 20000;
const ORPHAN_MS = 8000;

interface SlotLook {
  /** Width in px. */
  w: number;
  /** Background colour. */
  bg: string;
  /** Bottom margin (Gmail's list card's). */
  mb: string;
}

let last = '';
/** The main script, each time it lays the panel out (not while an email folds it to its rail). */
export function rememberSlot(look: SlotLook) {
  const v = JSON.stringify(look);
  if (v === last) return;
  last = v;
  try {
    localStorage.setItem(SLOT_KEY, v);
  } catch {
    /* storage blocked: the next load slides nothing in, as before */
  }
}

function storedLook(): SlotLook | null {
  try {
    const v = JSON.parse(localStorage.getItem(SLOT_KEY) ?? 'null');
    if (v && typeof v.w === 'number' && v.w > 0 && typeof v.bg === 'string' && typeof v.mb === 'string') return v;
  } catch {
    /* fall through */
  }
  return null;
}

/** The slot's styles, as layout() in the main script sets them. */
export function applySlotLook(el: HTMLElement, look: SlotLook) {
  const s = el.style;
  s.setProperty('flex', `0 0 ${look.w}px`);
  s.setProperty('width', `${look.w}px`);
  s.setProperty('overflow', 'hidden');
  s.setProperty('height', 'auto');
  s.setProperty('align-self', 'stretch');
  // Takes the row's height, never gives it (see index.tsx).
  s.setProperty('contain', 'size');
  s.setProperty('display', 'block');
  s.setProperty('position', 'relative');
  s.setProperty('background', look.bg);
  s.setProperty('margin-bottom', look.mb);
  s.setProperty('border-radius', '16px 0 0 16px');
}

/*
 * Gmail draws its main column (div.bkK, with the list's toolbar and the empty
 * reading pane) a few frames before the main area inside it exists, and those
 * frames painted it full width: waiting for the main area, the slot came
 * 0.4s late and the column still jumped 192px (live, 1.0.201). So the column
 * counts by itself too: beside the left navigation in Gmail's flex row.
 */
function earlyColumn(): { column: HTMLElement; row: HTMLElement } | null {
  const column = document.querySelector<HTMLElement>('div.bkK');
  const row = column?.parentElement;
  if (!column || !row || row === document.body) return null;
  const cs = getComputedStyle(row);
  if (!cs.display.includes('flex') || cs.flexDirection.startsWith('column')) return null;
  const nav = [...row.querySelectorAll('[role="navigation"]')].some((n) => !column.contains(n));
  return nav ? { column, row } : null;
}

/** document_start. `on`: bundles were on at the last start. */
export function bootPlaceholders(on: boolean) {
  const look = on ? storedLook() : null;
  let slotDone = !look;
  let buttonDone = false;
  const dark = (() => {
    try {
      return localStorage.getItem('gb-dark') === '1';
    } catch {
      return false;
    }
  })();

  const placeSlot = () => {
    if (slotDone || !look) return;
    const slot = (document.querySelector('div[role="main"]') ? findSlot() : null) ?? earlyColumn();
    if (!slot) return;
    slotDone = true;
    const before = slot.column.getBoundingClientRect().left;
    const host = document.createElement('div');
    host.className = 'gmail-bundles-slot';
    host.setAttribute(BOOT_SLOT_ATTR, '');
    host.dataset.gbHost = '';
    applySlotLook(host, look);
    slot.row.insertBefore(host, slot.column);
    // Gmail's 16px gutter left of its list card goes when our slot stands between them.
    host.setAttribute(BOOT_GUTTER_ATTR, String(Math.max(0, Math.round(before - host.getBoundingClientRect().left))));
    setTimeout(() => {
      // Still not adopted (the main script failed, or bundles were turned off meanwhile).
      if (host.hasAttribute(BOOT_SLOT_ATTR)) host.remove();
    }, ORPHAN_MS);
  };

  const placeButton = () => {
    if (buttonDone) return;
    const a = onOffAnchor();
    if (!a?.parentElement) return;
    buttonDone = true;
    installOnOffStyle();
    const btn = makeOnOffButton();
    btn.setAttribute(BOOT_BUTTON_ATTR, '');
    paintOnOff(btn, on, dark);
    a.parentElement.insertBefore(btn, a);
  };

  const check = () => {
    placeButton();
    placeSlot();
    if (slotDone && buttonDone) mo.disconnect();
  };
  const mo = new MutationObserver(check);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => mo.disconnect(), GIVE_UP_MS);
}

/** The main script: the slot the boot script made, now ours (or null). */
export function adoptBootSlot(): { host: HTMLElement; gutter: number } | null {
  const host = document.querySelector<HTMLElement>(`.gmail-bundles-slot[${BOOT_SLOT_ATTR}]`);
  if (!host) return null;
  host.removeAttribute(BOOT_SLOT_ATTR);
  return { host, gutter: Number(host.getAttribute(BOOT_GUTTER_ATTR)) || 0 };
}

/** Bundles off at start: the boot script's slot has no place in plain Gmail. */
export function dropBootSlot() {
  document.querySelector(`.gmail-bundles-slot[${BOOT_SLOT_ATTR}]`)?.remove();
}
