/**
 * What the options page keeps, in the shape it is kept in. (lib/app/stored.ts
 * is how a Gmail tab reads the same values.) What an earlier version kept
 * beside it stays as it was found.
 */
import type { HomeSection } from '../core/home';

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
  /** Shortcuts turned off on the options page (ids from ./keys). */
  keysOff?: string[];
  /** Record manual label changes. Default true. */
  logOn?: boolean;
  /** Keep at most this many label changes. Default 3000. */
  logMax?: number;
}

export const DEFAULT_PREFS: UiPrefs = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true };

export interface BundleSettings {
  /** Label paths, in the order the user pinned them. */
  pinned: string[];
  /** Label paths never shown as bundles. */
  hidden: string[];
  /** What "nothing left" means. */
  countMode: 'all' | 'unread';
  showNoLabel: boolean;
  /** Drop bundles with nothing left (pinned ones always stay). Default true. */
  hideDone?: boolean;
  /** Nested labels: a bundle per label (leaf, default) or one per top-level label (parent). */
  nested?: 'leaf' | 'parent';
  home: HomeSection[];
  /** Home as stacked section cards (default) or one combined list. */
  homeLayout?: 'sections' | 'list';
  /** Unused since 0.2.11 (the hyphen form is Gmail's own); kept so old saved settings load. */
  labelForms?: Record<string, unknown>;
  /**
   * Inbox conversations a label search misses: Gmail matches labels per
   * email, so a conversation whose newest (inbox) email lacks the label is
   * not found by in:inbox label:X. Each is added to its bundle by subject.
   */
  include?: Record<string, unknown[]>;
}

export const DEFAULT_SETTINGS: BundleSettings = {
  pinned: [],
  hidden: [],
  countMode: 'all',
  showNoLabel: true,
  hideDone: true,
  nested: 'leaf',
  home: [
    { id: 'starred', name: 'Starred', query: 'is:starred' },
    { id: 'important', name: 'Important', query: 'is:important in:inbox' },
  ],
};
