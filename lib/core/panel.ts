/**
 * The bundles the panel lists: which ones, in what order, with what counts.
 * They are made from what the core knows of the inbox (panel.test.ts checks
 * them against a reckoning of its own). A bundle's key is the key of its screen
 * (inView), so the panel's count and the list it opens always agree.
 */
import { bundleFor, type Grouping } from './bundles';
import { DEFAULT_HOME, type HomeSection } from './home';
import { HOME, INBOX, labelView, NO_LABEL, type Facts, type ViewKey } from './types';

/** The settings that decide what the panel lists. */
export interface PanelSettings extends Grouping {
  /** Label paths, in the order the user pinned them. */
  pinned: readonly string[];
  /** What "nothing left" means: no mail, or no unread mail. */
  countMode: 'all' | 'unread';
  showNoLabel: boolean;
  /** Bundles with nothing left are not listed (pinned ones always are). */
  hideDone: boolean;
  /** What is on Home (home.ts). */
  home: readonly HomeSection[];
  /** Home as a card for each of its sections, or as one list. */
  homeLayout: 'sections' | 'list';
}

export const DEFAULT_PANEL: PanelSettings = { hidden: [], nested: 'leaf', pinned: [], countMode: 'all', showNoLabel: true, hideDone: true, home: DEFAULT_HOME, homeLayout: 'sections' };

export interface BundleInfo {
  /** The key of its screen. */
  key: ViewKey;
  /** 'home': not a bundle, the panel's first entry. 'inbox': the whole inbox, a screen the panel does not list. */
  kind: 'home' | 'inbox' | 'label' | 'nolabel';
  /** The full label path, for a label's bundle. */
  label?: string;
  /** What the panel calls it: the last part of the path. */
  name: string;
  /** The path before the name, for a nested label. */
  parent?: string;
  total: number;
  unread: number;
  /** Gmail's colour of the label. Empty when it has none. */
  color: string;
  pinned: boolean;
  /** Nothing left, by the count mode. */
  done: boolean;
  /** It has older mail that is not counted: the inbox is too long to be read to its end. */
  part?: boolean;
}

/** How much is in it, with a plus where it can have more. */
export const sumOf = (b: Pick<BundleInfo, 'total' | 'part'>): string => `${b.total}${b.part ? '+' : ''}`;

/** What the panel goes by of a conversation in the inbox. */
export type Counted = Pick<Facts, 'unread' | 'labels' | 'labelColors'>;

const splitPath = (label: string): { name: string; parent?: string } => {
  const i = label.lastIndexOf('/');
  return i < 0 ? { name: label } : { name: label.slice(i + 1), parent: label.slice(0, i) };
};

/**
 * The bundles of the inbox `rows` (in the inbox's order): the pinned ones
 * in the order they were pinned, then the others by most unread, then most
 * mail, then name, then "No label". A conversation with two labels counts
 * in both. A bundle with nothing left is not listed unless it is pinned.
 */
export function bundlesOf(rows: readonly Counted[], s: PanelSettings): BundleInfo[] {
  const parentMode = s.nested === 'parent';
  const keyOf = (l: string): string => bundleFor(l, s);
  const byLabel = new Map<string, Counted[]>();
  const colors = new Map<string, string>();
  const noLabel: Counted[] = [];
  for (const r of rows) {
    const labels = r.labels.filter((l) => !s.hidden.includes(l) && !s.hidden.includes(keyOf(l)));
    if (!labels.length) noLabel.push(r);
    const keys = new Set<string>();
    for (const l of labels) {
      const k = keyOf(l);
      const c = r.labelColors[l];
      // The bundle's own label decides its colour; until it shows, the first sublabel's does.
      if (c && (!colors.has(k) || l === k)) colors.set(k, c);
      keys.add(k);
    }
    for (const k of keys) {
      if (!byLabel.has(k)) byLabel.set(k, []);
      byLabel.get(k)!.push(r);
    }
  }
  // A pinned bundle is listed with no mail in it too.
  const pinnedKeys = pinnedBundles(s);
  for (const p of pinnedKeys) if (!byLabel.has(p) && !s.hidden.includes(p)) byLabel.set(p, []);

  const count = (list: readonly Counted[]): Pick<BundleInfo, 'total' | 'unread' | 'done'> => {
    const unread = list.filter((r) => r.unread).length;
    return { total: list.length, unread, done: (s.countMode === 'unread' ? unread : list.length) === 0 };
  };
  const label = (l: string): BundleInfo => ({
    key: labelView(l),
    kind: 'label',
    label: l,
    ...(parentMode ? { name: l } : splitPath(l)),
    ...count(byLabel.get(l)!),
    color: colors.get(l) ?? '',
    pinned: pinnedKeys.includes(l),
  });

  const pinned = pinnedKeys.filter((p) => byLabel.has(p)).map(label);
  const others = [...byLabel.keys()]
    .filter((l) => !pinnedKeys.includes(l))
    .map(label)
    .filter((b) => !s.hideDone || !b.done)
    .sort((a, b) => b.unread - a.unread || b.total - a.total || a.name.localeCompare(b.name));
  const out = [...pinned, ...others];
  if (s.showNoLabel) {
    const none: BundleInfo = { key: NO_LABEL, kind: 'nolabel', name: 'No label', ...count(noLabel), color: '', pinned: false };
    if (!s.hideDone || !none.done) out.push(none);
  }
  return out;
}

/** The bundles that are pinned, in their order. With one per top-level label a pinned label below it pins that. */
export const pinnedBundles = (s: Pick<PanelSettings, 'pinned' | 'nested'>): string[] => [...new Set(s.pinned.map((l) => bundleFor(l, s)))];

/** The pinned labels once the pinned bundles stand as in `order`: those under one bundle move together, and none is lost. */
export function pinnedAs(s: Pick<PanelSettings, 'pinned' | 'nested'>, order: readonly string[]): string[] {
  const place = (l: string): number => order.indexOf(bundleFor(l, s));
  return [...s.pinned].sort((a, b) => place(a) - place(b));
}

/**
 * The pinned labels once the bundle of `label` is pinned (`on`), after all
 * the others, or is not any more. With a bundle per top-level label one
 * pinned label below it pins the bundle too: it goes with it. Where the
 * bundle is that already, nothing changes.
 */
export function pinnedWith(s: Pick<PanelSettings, 'pinned' | 'nested'>, label: string, on: boolean): string[] {
  const its = (p: string): boolean => p === label || (s.nested === 'parent' && p.startsWith(label + '/'));
  if (!on) return s.pinned.filter((p) => !its(p));
  return s.pinned.some(its) ? [...s.pinned] : [...s.pinned, label];
}

/** A bundle whose place goes by its counts: a label's that is not pinned. */
const sortable = (b: BundleInfo): boolean => b.kind === 'label' && !b.pinned;

/** The keys of the bundles whose place goes by their counts, in the order `live` has them: what `keepOrder` holds on to. */
export const orderOf = (live: readonly BundleInfo[]): ViewKey[] => live.filter(sortable).map((b) => b.key);

/**
 * `live` with the unpinned label bundles in the order `held` has them: the
 * counts change as the user reads and archives, and a bundle that moved up
 * or down under the user's eyes was hard to follow (decided 2026-12-16). A
 * bundle `held` does not know goes in after the bundle it follows in
 * `live`. `held` null: the live order.
 */
export function keepOrder(held: readonly ViewKey[] | null, live: readonly BundleInfo[]): BundleInfo[] {
  if (!held) return [...live];
  const moving = live.filter(sortable);
  const first = live.findIndex(sortable);
  if (first < 0) return [...live];
  const at = new Map(held.map((k, i) => [k, i]));
  const out = moving.filter((b) => at.has(b.key)).sort((a, b) => at.get(a.key)! - at.get(b.key)!);
  moving.forEach((b, i) => {
    if (at.has(b.key)) return;
    const prev = i > 0 ? out.indexOf(moving[i - 1]!) : -1;
    out.splice(prev + 1, 0, b);
  });
  const rest = live.filter((b) => !sortable(b));
  rest.splice(first, 0, ...out);
  return rest;
}

/**
 * Home, the panel's first entry. `rows`: what belongs on it at this moment.
 * It is never "done": with nothing on it, it shows no count. It stands as
 * the pinned bundles do, so there is a line below it whether or not any
 * bundle is pinned.
 */
export function homeEntry(rows: readonly Facts[]): BundleInfo {
  return { key: HOME, kind: 'home', name: 'Home', total: rows.length, unread: rows.filter((r) => r.unread).length, color: '', pinned: true, done: false };
}

/**
 * The whole inbox: every conversation in it, whatever its labels. The panel
 * does not list it, and it is never "done".
 */
export function inboxEntry(rows: readonly Counted[]): BundleInfo {
  return { key: INBOX, kind: 'inbox', name: 'Inbox', total: rows.length, unread: rows.filter((r) => r.unread).length, color: '', pinned: false, done: false };
}

/**
 * Where the screen goes when the bundle `key` has nothing left: to the
 * first bundle below it that has something left, else to the nearest such
 * one above it, else to the whole inbox. Never to Home. `order`: the
 * panel's keys as they stood while the bundle was still among them;
 * `live`: the bundles as they are now. (Without the second step the screen went
 * to the top from the bottom of the panel, and the bundle just above was
 * wanted, decided 2026-12-17.)
 */
export function nextOf(order: readonly ViewKey[], key: ViewKey, live: readonly BundleInfo[]): ViewKey {
  const i = order.indexOf(key);
  const onward = [...order.slice(i + 1), ...order.slice(0, Math.max(i, 0)).reverse()];
  const now = new Map(live.map((b) => [b.key, b]));
  for (const k of onward) {
    const b = now.get(k);
    if (b && b.kind !== 'home' && !b.done && b.total > 0) return k;
  }
  return INBOX;
}
