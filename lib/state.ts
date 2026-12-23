/** App state as Preact signals, shared by the panel and the keyboard layer. */
import { computed, effect, signal } from '@preact/signals';
import { DEFAULT_SETTINGS, groupRows, homeBundle, type Bundle, type BundleSettings, type RowData } from './bundles/group';

export type Zone = 'panel' | 'list' | 'reader';

export interface UiPrefs {
  width: number;
  /** User collapsed the panel by hand. */
  collapsed: boolean;
  /** Collapse to a rail while the right split shows an email. */
  autoCollapse: boolean;
  /** After a bundle is emptied, go to the next bundle with mail. */
  autoAdvance: boolean;
  /** With right split, hide the reading pane while no email is open. */
  hideEmptyPane: boolean;
  /** Mark an email read as soon as it opens in the split pane (Gmail waits ~3s). */
  markReadOnOpen?: boolean;
  /** Shortcuts turned off on the options page (ids from lib/keys/catalog). */
  keysOff?: string[];
  /** Record manual label changes. Default true. */
  logOn?: boolean;
  /** Keep at most this many label changes. Default 3000. */
  logMax?: number;
}

export const DEFAULT_PREFS: UiPrefs = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true };

export const settings = signal<BundleSettings>(DEFAULT_SETTINGS);
export const prefs = signal<UiPrefs>(DEFAULT_PREFS);
/** The panel width while its edge is being dragged; saved to prefs once, on release. */
export const dragWidth = signal<number | null>(null);

/** Last inbox rows we parsed (Gmail only renders the inbox when it is on screen). */
export const inboxRows = signal<RowData[]>([]);
/** When inboxRows was last read from the page. */
export const inboxSeenAt = signal(0);
/** Gmail's inbox total ("1–50 of 234"), and its page size; null until seen or when Gmail says "many". */
/** Gmail's own unread count for the inbox (its sidebar), when it can be read. */
export const inboxUnread = signal<number | null>(null);
/** The inbox scan is flipping through pages. */
export const scanning = signal(false);
export const inboxTotal = signal<{ total: number | null; pageSize: number } | null>(null);
/** Live counts for a bundle whose search is on screen now, keyed by bundle key. */
export const liveCounts = signal<Record<string, { total: number; unread: number }>>({});

export const activeKey = signal<string | null>(null);
/** A label bundle's View all search (archived mail too) is on screen: that bundle's key. */
export const allKey = signal<string | null>(null);
/**
 * While Refresh reads the inbox pages behind a frozen copy of the list, the
 * view the user was on: the panel highlight and the header stay on it
 * (the list stays put during a refresh).
 */
export const heldView = signal<{ key: string | null; all: string | null } | null>(null);
/** The bundle the user sees: the held one during a refresh, else Gmail's. */
export const shownKey = computed(() => {
  const h = heldView.value;
  return h ? (h.key ?? h.all) : (activeKey.value ?? allKey.value);
});
/** The view on screen is a View all. */
export const shownAll = computed(() => {
  const h = heldView.value;
  return h ? !h.key && !!h.all : !activeKey.value && !!allKey.value;
});
export const zone = signal<Zone>('list');
export const readerOpen = signal(false);
export const splitView = signal(false);
export const dark = signal(false);
/** The probe pauses our key layer so it can see Gmail's own behaviour. */
export const keyLayerPaused = signal(false);
/*
 * Ask the panel to take keyboard focus. Synchronous on purpose: the key
 * after ← must already land in the panel (a deferred effect let the next ↑
 * reach Gmail's list instead).
 */
export type PanelFocusOpts = {
  /** ← from Gmail's list: Gmail may focus its next row a moment later (an e just before). */
  fromList?: boolean;
  /** ↓ (1) or ↑ (-1) on an empty list: focus the panel and take that step in it. */
  step?: number;
};
let panelFocuser: ((o: PanelFocusOpts) => void) | null = null;
export function registerPanelFocus(fn: ((o: PanelFocusOpts) => void) | null) {
  panelFocuser = fn;
}
export function focusPanel(o: PanelFocusOpts = {}) {
  panelFocuser?.(o);
}

/** Bundles in their live order: unpinned ones by most unread, then most mail. */
const liveBundles = computed<Bundle[]>(() => {
  const live = liveCounts.value;
  const list = groupRows(inboxRows.value, settings.value).map((b) => {
    const l = live[b.key];
    if (!l) return b;
    const left = settings.value.countMode === 'unread' ? l.unread : l.total;
    return { ...b, total: l.total, unread: l.unread, done: left === 0 };
  });
  return [homeBundle(settings.value, live.home), ...list];
});

const sortable = (b: Bundle) => b.kind === 'label' && !b.pinned;

/*
 * The order of the unpinned bundles the panel keeps while the user works.
 * Re-sorted the moment a count changed, rows jumped 35px under the user's
 * eyes (QA D13). Then (12-15, option C) it re-sorted each time the user went
 * to another bundle: reading mail changed the counts, so a bundle moved up
 * or down as the user went down the list (Jay 2026-12-16). Now the order is
 * set once when the page has its bundles and again only after a refresh the
 * user asked for; a new bundle goes in after the bundle it follows.
 * null: the live order.
 */
export const heldOrder = signal<string[] | null>(null);
/** The pointer is over the panel or the panel has keyboard focus. */
export const panelEngaged = signal(false);

/** A bundle just cleared and on its way back (z, before Gmail has undone it): it keeps its place and its light. */
export const backSoon = signal<{ bundle: Bundle; index: number } | null>(null);

export const bundles = computed<Bundle[]>(() => {
  const back = backSoon.value;
  const list = [...liveBundles.value];
  if (back && !list.some((b) => b.key === back.bundle.key)) list.splice(back.index, 0, back.bundle);
  const held = heldOrder.value;
  if (!held) return list;
  const live = list.filter(sortable);
  const at = new Map(held.map((k, i) => [k, i]));
  // Kept bundles in their held order; a new one goes in after the bundle it follows in the live order.
  const out: Bundle[] = live.filter((b) => at.has(b.key)).sort((a, b) => at.get(a.key)! - at.get(b.key)!);
  live.forEach((b, i) => {
    if (at.has(b.key)) return;
    const prev = i > 0 ? out.indexOf(live[i - 1]!) : -1;
    out.splice(prev + 1, 0, b);
  });
  const first = list.findIndex(sortable);
  if (first < 0) return list;
  const rest = list.filter((b) => !sortable(b));
  rest.splice(first, 0, ...out);
  return rest;
});

/** Sort the bundles again once the refresh that is starting is done. */
let resortDue = true;
export function resortAfterRefresh() {
  resortDue = true;
}

/** Start keeping the order: call once in the Gmail tab. */
export function installOrderHold() {
  const apply = () => {
    if (!resortDue || panelEngaged.peek() || scanning.peek()) return;
    const next = liveBundles.peek().filter(sortable).map((b) => b.key);
    if (!next.length) return; // no bundles yet: wait for the first rows
    resortDue = false;
    const cur = heldOrder.peek();
    if (!cur || cur.join('\n') !== next.join('\n')) heldOrder.value = next;
  };
  // The first rows came in, or a refresh finished.
  effect(() => {
    void liveBundles.value;
    if (!scanning.value) apply();
  });
  // Left the panel while a sort was waiting.
  effect(() => {
    if (!panelEngaged.value) apply();
  });
}

/** A bundle just archived away: the panel shows it folding out for a moment. */
export const leaving = signal<{ bundle: Bundle; index: number; at: number } | null>(null);

/** The user expanded the panel while auto-collapse wanted a rail; cleared when the email closes. */
export const railOverride = signal(false);

export const autoRail = computed(() => prefs.value.autoCollapse && splitView.value && readerOpen.value);

export const railMode = computed(() => prefs.value.collapsed || (autoRail.value && !railOverride.value));

/** Expand or collapse, whichever the user sees as the opposite of now. */
export function togglePanel() {
  if (railMode.peek()) {
    if (prefs.peek().collapsed) prefs.value = { ...prefs.peek(), collapsed: false };
    if (autoRail.peek()) railOverride.value = true;
  } else if (autoRail.peek()) {
    railOverride.value = false;
  } else {
    prefs.value = { ...prefs.peek(), collapsed: true };
  }
}

/** Make sure the panel is expanded (e.g. when the user presses ← to reach it). */
export function expandPanel() {
  if (prefs.peek().collapsed) prefs.value = { ...prefs.peek(), collapsed: false };
  if (autoRail.peek()) railOverride.value = true;
}
