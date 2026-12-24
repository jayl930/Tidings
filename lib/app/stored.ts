/**
 * What the user set, as the new structure reads it: which labels are
 * bundles and in what order (per Gmail account), and how the screen is laid
 * out (for the whole browser). Kept where the structure in use keeps it,
 * under the same names, so both go by the same settings and the options
 * page sets them for both.
 *
 * It is handed the place they are kept in (`Kept`): the browser's synced
 * storage in Gmail's tab, a plain map in a test. Until a value was read the
 * defaults stand, and whoever draws by them is told when one comes in or
 * changes, here or in another tab.
 */
import { DEFAULT_PANEL, type PanelSettings } from '../core/panel';

/** How the screen is laid out. */
export interface Prefs {
  /** The panel's width, px. */
  width: number;
  /** The panel was folded to its rail by hand. */
  collapsed: boolean;
  /** The panel folds to its rail while an email is read beside the list. */
  autoCollapse: boolean;
  /** In Gmail's split layout: no empty pane while no email is being read, the list has the whole width. */
  hideEmptyPane: boolean;
  /** The options that turn keys off (the ids in lib/screen/keyTable.ts; one that is not known there turns nothing off). */
  keysOff: readonly string[];
}

export const DEFAULT_PREFS: Prefs = { width: 264, collapsed: false, autoCollapse: true, hideEmptyPane: true, keysOff: [] };

/** The panel is never narrower or wider than this, whatever was kept. */
export const MIN_WIDTH = 208;
export const MAX_WIDTH = 440;

/** Where the settings are kept, as the app is handed it. */
export interface Kept {
  /** `fn` gets the value kept under `key`: null when there is none, or when it cannot be read. */
  read(key: string, fn: (value: unknown) => void): void;
  /** `fn` gets the new value whenever the one under `key` changes, in this tab or in another. Returns the call that stops it. */
  watch(key: string, fn: (value: unknown) => void): () => void;
}

/** The names the settings are kept under: the ones the structure in use has. */
export const PREFS_KEY = 'sync:prefs';
export const settingsKey = (account: string): string => 'sync:settings:' + account;

const fields = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const strings = (v: unknown, or: readonly string[]): string[] => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : [...or]);
const flag = (v: unknown, or: boolean): boolean => (typeof v === 'boolean' ? v : or);

/** A kept value as settings: whatever it lacks, or has in a shape that is not the settings', is the default. */
export function asSettings(v: unknown): PanelSettings {
  const o = fields(v);
  const d = DEFAULT_PANEL;
  return {
    hidden: strings(o.hidden, d.hidden),
    nested: o.nested === 'parent' ? 'parent' : 'leaf',
    pinned: strings(o.pinned, d.pinned),
    countMode: o.countMode === 'unread' ? 'unread' : 'all',
    showNoLabel: flag(o.showNoLabel, d.showNoLabel),
    hideDone: flag(o.hideDone, d.hideDone),
  };
}

export function asPrefs(v: unknown): Prefs {
  const o = fields(v);
  const d = DEFAULT_PREFS;
  const width = typeof o.width === 'number' && Number.isFinite(o.width) ? Math.round(o.width) : d.width;
  return {
    width: Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width)),
    collapsed: flag(o.collapsed, d.collapsed),
    autoCollapse: flag(o.autoCollapse, d.autoCollapse),
    hideEmptyPane: flag(o.hideEmptyPane, d.hideEmptyPane),
    keysOff: strings(o.keysOff, d.keysOff),
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export class Stored {
  private look: Prefs = DEFAULT_PREFS;
  private rules: PanelSettings = DEFAULT_PANEL;
  /** The layout was read, or a change of it came in. */
  private lookKnown = false;
  private rulesKnown = false;
  private account: string | null = null;
  private stopLook: (() => void) | null;
  private stopRules: (() => void) | null = null;
  private on = true;

  /** `changed` runs whenever what `prefs()`, `settings()`, `prefsKnown()` or `settingsKnown()` say is another thing than before. */
  constructor(
    private kept: Kept,
    private changed: () => void,
  ) {
    this.stopLook = kept.watch(PREFS_KEY, (v) => this.gotLook(v));
    // A change that came in meanwhile is newer than what the read brings.
    kept.read(PREFS_KEY, (v) => !this.lookKnown && this.gotLook(v));
  }

  prefs(): Prefs {
    return this.look;
  }

  settings(): PanelSettings {
    return this.rules;
  }

  /** The layout is the user's own, not just the defaults for want of it. */
  prefsKnown(): boolean {
    return this.lookKnown;
  }

  /** The bundle settings are those of the account in use. */
  settingsKnown(): boolean {
    return this.rulesKnown;
  }

  /** The account whose bundle settings count: read now, and followed from now on. */
  use(account: string): void {
    if (!this.on || account === this.account) return;
    this.account = account;
    this.stopRules?.();
    const key = settingsKey(account);
    // What came for another account is not this one's: only a read or a change under this name counts.
    let got = false;
    const take = (v: unknown): void => {
      if (!this.on || this.account !== account) return;
      got = true;
      this.gotRules(v);
    };
    this.stopRules = this.kept.watch(key, take);
    this.kept.read(key, (v) => !got && take(v));
  }

  stop(): void {
    this.on = false;
    this.stopLook?.();
    this.stopRules?.();
    this.stopLook = this.stopRules = null;
  }

  private gotLook(v: unknown): void {
    if (!this.on) return;
    const next = asPrefs(v);
    if (this.lookKnown && same(next, this.look)) return;
    this.look = next;
    this.lookKnown = true;
    this.changed();
  }

  private gotRules(v: unknown): void {
    const next = asSettings(v);
    if (this.rulesKnown && same(next, this.rules)) return;
    this.rules = next;
    this.rulesKnown = true;
    this.changed();
  }
}
