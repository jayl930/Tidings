/**
 * The options page's view of what the Gmail tabs store: settings are per
 * Gmail account (sync), the label log per account (local), UI prefs shared.
 * Settings and prefs are read, followed and changed as a tab does it
 * (lib/app/stored.ts), so that a change here is of its own fields only.
 */
import { signal } from '@preact/signals';
import { storage } from 'wxt/utils/storage';
import type { LabelChange } from '../app/labelLog';
import { asPrefs, asSettings, Stored, type Prefs } from '../app/stored';
import type { PanelSettings } from '../core/panel';
import { browserKept } from './browserKept';
import { jobKey, listKey, reqKey, STALE_MS, type FilterList, type SortJob, type SortReq } from '../sort/protocol';

export const accounts = signal<string[]>([]);
export const account = signal<string | null>(null);
export const settings = signal<PanelSettings>(asSettings(null));
export const prefs = signal<Prefs>(asPrefs(null));
export const log = signal<LabelChange[]>([]);

const lKey = (a: string) => `local:labellog:${a}` as const;

/** Accounts that have settings or a log on this browser. */
export async function listAccounts(): Promise<string[]> {
  const [sync, local] = await Promise.all([browser.storage.sync.get(null), browser.storage.local.get(null)]);
  const found = new Set<string>();
  for (const k of Object.keys(sync)) if (k.startsWith('settings:')) found.add(k.slice(9));
  for (const k of Object.keys(local)) if (k.startsWith('labellog:') || k.startsWith('inbox:')) found.add(k.slice(k.indexOf(':') + 1));
  return [...found].sort();
}

/** The settings of the account on show. */
let stored: Stored | null = null;
let unwatch: (() => void) | null = null;

/** The page is about this account, once its settings were read: until then a click is for the one before. */
export async function selectAccount(a: string) {
  void storage.setItem('local:optionsAccount', a);
  void loadKnownLabels(a);
  const its = await new Promise<Stored>((read) => {
    const s: Stored = new Stored(browserKept(), () => {
      if (s === stored) show(s);
      else if (s.settingsKnown() && s.prefsKnown()) read(s);
    });
    s.use(a);
  });
  const l = await storage.getItem<LabelChange[]>(lKey(a));
  stored?.stop();
  unwatch?.();
  stored = its;
  account.value = a;
  show(its);
  log.value = l ?? [];
  unwatch = storage.watch<LabelChange[]>(lKey(a), (v) => (log.value = v ?? []));
}

function show(s: Stored) {
  settings.value = s.settings();
  prefs.value = s.prefs();
}

/** Labels this account has shown in its inbox, with Gmail's colour for each. */
export const knownLabels = signal<Map<string, string>>(new Map());

export async function loadKnownLabels(a: string) {
  const snap = await storage.getItem<{ rows: { labels: string[]; labelColors: Record<string, string> }[] }>(`local:inbox:${a}`);
  const m = new Map<string, string>();
  for (const r of snap?.rows ?? []) for (const l of r.labels) if (!m.has(l) || (!m.get(l) && r.labelColors[l])) m.set(l, r.labelColors[l] ?? '');
  knownLabels.value = m;
}

/**
 * Show the account the panel opened us from (or the URL names); else the one
 * last shown here; else any we know.
 */
export async function init(prefer?: string | null) {
  accounts.value = await listAccounts();
  const intent = await storage.getItem<OptionsIntent>('local:optionsIntent');
  const last = await storage.getItem<string>('local:optionsAccount');
  const pick = [prefer, intent?.account, last, accounts.value[0]].find((a) => a && accounts.value.includes(a));
  if (pick) await selectAccount(pick);
}

export const setSettings = (change: Partial<PanelSettings>) => stored?.setSettings(() => change);
export const setPrefs = (change: Partial<Prefs>) => stored?.setPrefs(change);

export function clearLog() {
  const a = account.peek();
  if (!a) return;
  log.value = [];
  void storage.setItem(lKey(a), []);
}

export interface OptionsIntent {
  account: string | null;
  at: number;
}

/** What the panel asked to show (the account), now and whenever it asks again. */
export function onIntent(cb: (i: OptionsIntent) => void) {
  void storage.getItem<OptionsIntent>('local:optionsIntent').then((i) => i && cb(i));
  return storage.watch<OptionsIntent>('local:optionsIntent', (i) => i && cb(i));
}

/** Everything a person set, as one file: this account's settings and the shared prefs. */
export function exportSettings(): string {
  return JSON.stringify({ kind: 'gmail-bundles-settings', version: 1, settings: settings.peek(), prefs: prefs.peek() }, null, 2);
}

export function importSettings(text: string): string | null {
  let data: { kind?: string; settings?: Partial<PanelSettings>; prefs?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    return 'That file is not a settings file.';
  }
  if (data?.kind !== 'gmail-bundles-settings' || !data.settings || typeof data.settings !== 'object') return 'That file is not a settings file.';
  const s = data.settings;
  const strs = (x: unknown) => Array.isArray(x) && x.every((y) => typeof y === 'string');
  if ((s.pinned && !strs(s.pinned)) || (s.hidden && !strs(s.hidden))) return 'That settings file is damaged.';
  setSettings(asSettings(s));
  if (data.prefs && typeof data.prefs === 'object') setPrefs(asPrefs(data.prefs));
  return null;
}

export function resetSettings() {
  const { width, collapsed } = prefs.peek();
  setSettings(asSettings(null));
  setPrefs({ ...asPrefs(null), width, collapsed });
}

/* ---------- Sort existing mail (lib/sort) ---------- */

export const filterList = signal<FilterList | null>(null);
export const sortJob = signal<SortJob | null>(null);
let unwatchSort: Array<() => void> = [];

/** Ask this account's Gmail tab to read its filters, and follow its answers. */
export async function watchSort() {
  const a = account.peek();
  unwatchSort.forEach((u) => u());
  if (!a) return;
  const [l, j] = await Promise.all([storage.getItem<FilterList>(listKey(a)), storage.getItem<SortJob>(jobKey(a))]);
  filterList.value = l;
  sortJob.value = j;
  unwatchSort = [
    storage.watch<FilterList>(listKey(a), (v) => (filterList.value = v)),
    storage.watch<SortJob>(jobKey(a), (v) => (sortJob.value = v)),
  ];
  if (j?.state !== 'running' || Date.now() - j.at > STALE_MS) void storage.setItem<SortReq>(reqKey(a), { kind: 'list', at: Date.now() });
}

export function unwatchSortState() {
  unwatchSort.forEach((u) => u());
  unwatchSort = [];
}

export function runSort(ids: string[]) {
  const a = account.peek();
  if (a) void storage.setItem<SortReq>(reqKey(a), { kind: 'run', at: Date.now(), ids });
}

export function stopSort() {
  const a = account.peek();
  if (a) void storage.setItem<SortReq>(reqKey(a), { kind: 'stop', at: Date.now() });
}
