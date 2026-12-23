/**
 * Which conversations a screen of ours holds. The same rules as groupRows
 * (lib/bundles/group.ts) uses for the panel's counts, so a bundle's list and
 * its count always agree (bundles.test.ts checks one against the other).
 */
import { INBOX, NO_LABEL, type Facts, type ViewKey } from './types';

/** The settings that decide what is a bundle. */
export interface Grouping {
  /** Label paths never shown as bundles. */
  hidden: readonly string[];
  /** A bundle per label (leaf) or one per top-level label (parent). */
  nested: 'leaf' | 'parent';
}

export const DEFAULT_GROUPING: Grouping = { hidden: [], nested: 'leaf' };

/** The bundles a conversation's labels put it in. None: it is in "No label". */
export function bundleLabels(f: Facts, g: Grouping): string[] {
  const keyOf = (l: string) => (g.nested === 'parent' ? l.split('/')[0]! : l);
  const keys = new Set<string>();
  for (const l of f.labels) if (!g.hidden.includes(l) && !g.hidden.includes(keyOf(l))) keys.add(keyOf(l));
  return [...keys];
}

/**
 * A list whose rules are known here: the inbox or a bundle. Only of these
 * can anything be concluded from a conversation not being in them.
 */
export const isBundleList = (view: ViewKey): boolean => view === INBOX || view === NO_LABEL || view.startsWith('label:');

/** A conversation as it is now belongs on the screen `view`. Only mail in the inbox is in a bundle. */
export function inView(view: ViewKey, f: Facts, g: Grouping): boolean {
  if (!f.inbox) return false;
  if (view === INBOX) return true;
  if (view === NO_LABEL) return bundleLabels(f, g).length === 0;
  if (view.startsWith('label:')) return bundleLabels(f, g).includes(view.slice('label:'.length));
  return false;
}
