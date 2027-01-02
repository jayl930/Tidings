/**
 * What the user set, as a tab reads it: which labels are bundles and in what
 * order (per Gmail account), and how the screen is laid out (for the whole
 * browser). The options page sets it under the same names. Browsers of today
 * hold these settings, so the names and the shapes stay as they are.
 *
 * It is handed the place they are kept in (`Kept`): the browser's synced
 * storage in Gmail's tab, a plain map in a test. Until a value was read the
 * defaults stand, and whoever draws by them is told when one comes in or
 * changes, here or in another tab. What the user sets on the screen itself
 * (the panel folded, its width, a bundle pinned) is kept there too: item.ts
 * says how, so that nothing else in those values is lost.
 */
import { asViews, type GmailView } from '../core/gmailViews';
import type { HomeSection } from '../core/home';
import { DEFAULT_PANEL, type PanelSettings } from '../core/panel';
import { fields, Item, type Change, type Kept, type Told } from './item';

export type { Kept } from './item';

/** How the screen is laid out. */
export interface Prefs {
  /** The panel's width, px. */
  width: number;
  /** The panel was folded to its rail by hand. */
  collapsed: boolean;
  /** The panel folds to its rail while an email is read beside the list. */
  autoCollapse: boolean;
  /** After a bundle is emptied the screen goes on to the next one. */
  autoAdvance: boolean;
  /** An email counts as read as soon as it is up. Off: when Gmail says so (Core.isUp). */
  markReadOnOpen: boolean;
  /** In Gmail's split layout: no empty pane while no email is being read, the list has the whole width. */
  hideEmptyPane: boolean;
  /** The options that turn keys off (the ids in lib/screen/keyTable.ts; one that is not known there turns nothing off). */
  keysOff: readonly string[];
  /** Gmail's own views at the foot of the panel, first to last. The others are in the menu there. */
  views: readonly GmailView[];
  /** Changes of a label are written down in the label log (labelLog.ts). */
  logOn: boolean;
  /** How many of them are kept, the newest. */
  logMax: number;
}

export const DEFAULT_PREFS: Prefs = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, markReadOnOpen: true, hideEmptyPane: true, keysOff: [], views: ['sent', 'drafts'], logOn: true, logMax: 3000 };

/** The panel is never narrower or wider than this, whatever was kept. */
export const MIN_WIDTH = 208;
export const MAX_WIDTH = 440;

/** The names the settings are kept under. Browsers of today have them. */
export const PREFS_KEY = 'sync:prefs';
export const settingsKey = (account: string): string => 'sync:settings:' + account;

const strings = (v: unknown, or: readonly string[]): string[] => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : [...or]);
const flag = (v: unknown, or: boolean): boolean => (typeof v === 'boolean' ? v : or);
/** Home's sections: a list of them, each with its id, its name and its search. An empty list is one too. */
const sections = (v: unknown, or: readonly HomeSection[]): HomeSection[] => {
  const all = Array.isArray(v) ? v.map(fields) : null;
  if (!all?.every((s) => [s.id, s.name, s.query].every((x) => typeof x === 'string'))) return [...or];
  return all.map((s) => ({ id: s.id as string, name: s.name as string, query: s.query as string }));
};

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
    home: sections(o.home, d.home),
    homeLayout: o.homeLayout === 'list' ? 'list' : 'sections',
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
    autoAdvance: flag(o.autoAdvance, d.autoAdvance),
    markReadOnOpen: flag(o.markReadOnOpen, d.markReadOnOpen),
    hideEmptyPane: flag(o.hideEmptyPane, d.hideEmptyPane),
    keysOff: strings(o.keysOff, d.keysOff),
    views: asViews(strings(o.views, d.views)),
    logOn: flag(o.logOn, d.logOn),
    logMax: typeof o.logMax === 'number' && Number.isInteger(o.logMax) && o.logMax > 0 ? o.logMax : d.logMax,
  };
}

export class Stored {
  private look: Item<Prefs>;
  private rules: Item<PanelSettings>;
  private account: string | null = null;
  private on = true;

  /** `changed` runs whenever what `prefs()`, `settings()`, `prefsKnown()` or `settingsKnown()` say is another thing than before. */
  constructor(kept: Kept, changed: () => void) {
    this.look = new Item(kept, asPrefs, changed);
    this.rules = new Item(kept, asSettings, changed);
    this.look.under(PREFS_KEY);
  }

  prefs(): Prefs {
    return this.look.now;
  }

  settings(): PanelSettings {
    return this.rules.now;
  }

  /** The layout is the user's own, not just the defaults for want of it. */
  prefsKnown(): boolean {
    return this.look.known;
  }

  /** The bundle settings are those of the account in use. */
  settingsKnown(): boolean {
    return this.rules.known;
  }

  /** The user changed how the screen is laid out, here on the screen: these fields of it. */
  setPrefs(change: Partial<Prefs>, told?: Told): void {
    if (!this.on) return told?.(false);
    this.look.change(() => change, told);
  }

  /** The user changed something about the bundles: `change` makes the new fields from the settings as they stand. */
  setSettings(change: Change<PanelSettings>, told?: Told): void {
    if (!this.on) return told?.(false);
    this.rules.change(change, told);
  }

  /** The account whose bundle settings count: read now, and followed from now on. */
  use(account: string): void {
    if (!this.on || account === this.account) return;
    this.account = account;
    this.rules.under(settingsKey(account));
  }

  stop(): void {
    this.on = false;
    this.look.leave();
    this.rules.leave();
  }
}
