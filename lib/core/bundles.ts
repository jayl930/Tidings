/**
 * Which conversations a screen of ours holds. The panel counts by the same
 * rules (panel.ts), so a bundle's list and its count always agree
 * (bundles.test.ts checks both against a count of its own).
 */
import { INBOX, NO_LABEL, wideOf, type Facts, type ViewKey } from './types';

/** The settings that decide what is a bundle. */
export interface Grouping {
  /** Label paths never shown as bundles. */
  hidden: readonly string[];
  /** A bundle per label (leaf) or one per top-level label (parent). */
  nested: 'leaf' | 'parent';
}

export const DEFAULT_GROUPING: Grouping = { hidden: [], nested: 'leaf' };

/** The bundle a label falls in: its own, or its top-level label's. */
export const bundleFor = (label: string, g: Pick<Grouping, 'nested'>): string => (g.nested === 'parent' ? label.split('/')[0]! : label);

/** The bundles a conversation's labels put it in. None: it is in "No label". */
export function bundleLabels(f: Facts, g: Grouping): string[] {
  const keyOf = (l: string) => bundleFor(l, g);
  const keys = new Set<string>();
  for (const l of f.labels) if (!g.hidden.includes(l) && !g.hidden.includes(keyOf(l))) keys.add(keyOf(l));
  return [...keys];
}

/** A conversation as it is now belongs on the screen `view`. Only mail in the inbox is in a bundle, and its "View all" has all of the label but what is in Trash. (Which of that is in its "Sent", no row says: sentMail.ts.) */
export function inView(view: ViewKey, f: Facts, g: Grouping): boolean {
  const all = wideOf(view);
  if (all !== null) return !f.trash && bundleLabels(f, g).includes(all);
  if (!f.inbox) return false;
  if (view === INBOX) return true;
  if (view === NO_LABEL) return bundleLabels(f, g).length === 0;
  if (view.startsWith('label:')) return bundleLabels(f, g).includes(view.slice('label:'.length));
  return false;
}
