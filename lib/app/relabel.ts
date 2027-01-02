/**
 * What the user set by the names of labels, as some of them are called something
 * else from now on or are gone: which are pinned and which hidden, and what a
 * section of Home searches for. (A section that searches for a label that is gone
 * stays as it is: it is the user's own, and may say more.)
 *
 * The tab that did it in Gmail (lib/labels) keeps this too, before it says so:
 * the settings page may be closed by then, or on show for another account.
 */
import { relabelled, spelled } from '../core/home';
import type { PanelSettings } from '../core/panel';
import { Stored, type Kept } from './stored';

/** What each of these labels is called now. Null: it is gone. */
export type Names = ReadonlyMap<string, string | null>;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Those of the settings that are others with the new names. */
function along(now: PanelSettings, names: Names): Partial<PanelSettings> {
  const words = new Map([...names].flatMap(([was, is]) => (is === null ? [] : [[spelled(was), spelled(is)]])));
  const list = (labels: readonly string[]): string[] => [...new Set(labels.flatMap((l) => (names.has(l) ? (names.get(l) ?? []) : l)))];
  const all: Partial<PanelSettings> = { pinned: list(now.pinned), hidden: list(now.hidden), home: now.home.map((s) => ({ ...s, query: relabelled(s.query, words) })) };
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => !same(v, now[k as keyof PanelSettings])));
}

/** They are kept, over what is set for this account by then. */
export const goAlong = (kept: Kept, account: string) => (names: Names): Promise<void> =>
  new Promise((done) => {
    const stored = new Stored(kept, () => {});
    stored.use(account);
    stored.setSettings((now) => along(now, names), () => (stored.stop(), done()));
  });
