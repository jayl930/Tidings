/**
 * What stands in our places in the first frame of a tab, before anything can
 * be asked: the panel with its head, Home, and a row in grey for each bundle
 * there was the last time, the header of what will be on screen, and Home's
 * cards in grey. Nothing in it can be used yet.
 *
 * It is made of the same parts and by the same style sheets as what comes
 * after it (panel.ts, header.ts, skeleton.ts). The script that starts
 * everything draws those in the very same elements a moment later, in one
 * step: whoever looks at the page sees nothing of that.
 */
import type { BundleInfo } from '../core/panel';
import { HOME, INBOX, type Part } from '../core/types';
import { el, rootOf, setTheme } from './el';
import { Header } from './header';
import { drawBundle, foldAs, greyRows, panelParts, PANEL_CSS, type Grey } from './panel';
import { Skeleton, type SkeletonCard } from './skeleton';

export interface EarlyState {
  /** What will be on screen: Home, the whole inbox, or (null) a view of Gmail's own. */
  on: 'home' | 'inbox' | null;
  /** The list on screen will be that of this bundle: the tab was on it as it was loaded anew. `part`: what of its mail it shows. */
  bundle?: { is: Pick<BundleInfo, 'key' | 'kind' | 'name' | 'color'>; part: Part } | null;
  /** The panel is folded to its rail. */
  rail: boolean;
  /** Gmail is in a dark theme. */
  dark: boolean;
  /** How much was on Home the last time. */
  home: { total: number; unread: number };
  /** How many bundles there were. Null: nothing is said of them. */
  grey: Grey | null;
  /** Home's cards. Null: none are drawn. */
  cards: readonly SkeletonCard[] | null;
  /** The rows that will come are the narrow ones of a split layout. */
  narrow: boolean;
}

const HOME_ENTRY = { key: HOME, kind: 'home', name: 'Home', color: '', pinned: true, done: false } as const;
const INBOX_ENTRY: BundleInfo = { key: INBOX, kind: 'inbox', name: 'Inbox', total: 0, unread: 0, color: '', pinned: false, done: false };

/** `panel`, `head`, `band`: the places of the panel, of the header, and of what stands right above the cards. */
export function drawEarly({ panel, head, band }: { panel: HTMLElement; head: HTMLElement; band: HTMLElement }, s: EarlyState): void {
  const doc = panel.ownerDocument;
  const root = rootOf(panel, PANEL_CSS);
  setTheme(panel, s.dark);
  const { aside, list, folder } = panelParts(doc);
  aside.classList.toggle('rail', s.rail);
  foldAs(folder, s.rail);
  const home = el(doc, 'div');
  drawBundle(home, { ...HOME_ENTRY, ...s.home }, s.on === 'home', false, s.rail);
  list.append(home, ...greyRows(doc, s.grey ?? [0, 0], s.rail));
  root.append(aside);
  // (Only a pinned bundle was on show with more than its mail in the inbox.)
  const part = (s.on && s.bundle?.part) || 'inbox';
  new Header(head, { clear: () => {}, view: () => {} }).render({ bundle: s.on === 'home' ? { ...HOME_ENTRY, total: 0, unread: 0 } : s.on && { ...INBOX_ENTRY, ...s.bundle?.is }, part, parts: part === 'inbox' ? null : {}, dark: s.dark });
  new Skeleton(band).render({ cards: s.cards, bar: true, fades: false, narrow: s.narrow, dark: s.dark });
}
