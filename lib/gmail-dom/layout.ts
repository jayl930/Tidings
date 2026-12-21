import { dbg } from '../debug';
/**
 * Where our panel goes in Gmail's page.
 *
 * Gmail lays out [left nav][main column] as a horizontal flex row. We insert
 * our panel as a sibling just before the main column, so Gmail's own flex
 * layout makes room for it: no overlap, no margins on Gmail's elements.
 * If no such row is found, the caller falls back to an overlay.
 */

export interface Slot {
  /** The element our host goes in front of (Gmail's main column). */
  column: HTMLElement;
  /** Its parent, the flex row. */
  row: HTMLElement;
}

/**
 * Gmail's main area, never one of our copies of it: the snapshot of a list
 * (#gb-snap) and of its toolbar (#gb-snap-tb) carry role=main too, for
 * Gmail's styles. While Gmail swaps the list's container on a switch, its
 * own main area is out of the page for a frame or two, and the copy was
 * taken for it (QA 2026-12-13).
 */
export function gmailMain(): HTMLElement | null {
  return document.querySelector<HTMLElement>('div[role="main"]:not(#gb-snap):not(#gb-snap-tb)');
}

/** Gmail's other apps in the same page (Meet, Chat): no mail list, no mail navigation. */
export function otherApp(hash = location.hash): boolean {
  return /^#(calls|chat|rooms|spaces)(\/|$)/.test(hash);
}

export function findSlot(): Slot | null {
  const main = gmailMain();
  if (!main) return null;
  // Gmail's left nav. Some pages carry their own navigation inside the main
  // area (Settings' tab bar is a role=navigation), which is not the sidebar:
  // counting it made every ancestor "contain the nav", so no slot was found
  // and the panel fell back to an overlay on top of Gmail's nav (2026-12-08).
  const isSideNav = (n: Element) => !main.contains(n);
  let el: HTMLElement | null = main;
  while (el && el.parentElement && el.parentElement !== document.body) {
    const parent: HTMLElement = el.parentElement;
    const cs = getComputedStyle(parent);
    const isRow = cs.display.includes('flex') && !cs.flexDirection.startsWith('column');
    const navs = [...parent.querySelectorAll('[role="navigation"]')].filter(isSideNav);
    const hasNav = navs.length > 0;
    const elHasNav = navs.some((n) => el!.contains(n));
    if (isRow && hasNav && !elHasNav) return { column: el, row: parent };
    el = parent;
  }
  return null;
}

/** Ancestor chain of Gmail's main area, for the probe report. */
export function mainAncestry(): { el: string; display: string; dir: string; left: number; width: number; hasNav: boolean }[] {
  const out = [];
  let el: HTMLElement | null = document.querySelector<HTMLElement>('div[role="main"]');
  while (el && el !== document.body && out.length < 14) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).slice(0, 4).join('.');
    out.push({
      el: el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''),
      display: cs.display,
      dir: cs.flexDirection,
      left: Math.round(r.left),
      width: Math.round(r.width),
      hasNav: !!el.querySelector('[role="navigation"]'),
    });
    el = el.parentElement;
  }
  return out;
}

/*
 * Gmail sizes its split panes in script, on window resize. When we change
 * the space it has (panel width, or showing the split pane we had hidden),
 * it keeps stale sizes: a just-opened email showed with height 0, blank
 * (verified 2026-12-07). Tell it to measure again.
 */
let nudgeTimer: ReturnType<typeof setTimeout> | undefined;
let nudgeQueued = false;
/**
 * `late`: once more after a width transition of ours has run (a manual
 * collapse or resize). Not for changes made in one step (an email opening or
 * closing, the empty pane shown or hidden): that second pass made Gmail lay
 * out the whole page again ~220ms after an email opened, a long frame in the
 * middle of the list's glide (QA 2026-12-17).
 */
export function nudgeGmailLayout(late = false) {
  /*
   * In this frame, before it paints: Gmail sizes its panes synchronously on
   * resize. Sent a frame later (a rAF), the pane showed first at the old
   * sizes and the email re-wrapped in the next frame, after a 140ms Gmail
   * frame: two visible jumps for one open (QA 2026-12-14, right split).
   * Several calls in one task send one resize.
   */
  if (!nudgeQueued) {
    nudgeQueued = true;
    queueMicrotask(() => {
      nudgeQueued = false;
      const t = performance.now();
      window.dispatchEvent(new Event('resize'));
      const d = performance.now() - t;
      if (d >= 8) dbg('slow: Gmail sized its panes in', Math.round(d), 'ms');
    });
  }
  if (!late) return;
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
}
