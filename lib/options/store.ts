/**
 * The options page's view of what the Gmail tabs store: settings are per
 * Gmail account (sync), the label log per account (local), UI prefs shared.
 * Settings and prefs are read, followed and changed as a tab does it
 * (lib/app/stored.ts), so that a change here is of its own fields only.
 */
import { computed, signal } from '@preact/signals';
import { storage } from 'wxt/utils/storage';
import { asNoted, notedLabels, noteKey } from '../app/inboxNote';
import type { LabelChange } from '../app/labelLog';
import { asPrefs, asSettings, Stored, type Prefs } from '../app/stored';
import { CATEGORIES } from '../core/ops';
import type { PanelSettings } from '../core/panel';
import { browserKept } from './browserKept';
import { FREE_MS } from '../app/sorting';
import { ELSE_MS, labelReqKey, labelsKey, type Label, type LabelAnswer, type LabelReq } from '../labels/protocol';
import { jobKey, LIST_MS, listKey, reqKey, STALE_MS, type FilterList, type SortJob, type SortReq } from '../sort/protocol';

export const account = signal<string | null>(null);
export const settings = signal<PanelSettings>(asSettings(null));
export const prefs = signal<Prefs>(asPrefs(null));
export const log = signal<LabelChange[]>([]);

const lKey = (a: string) => `local:labellog:${a}` as const;
const nKey = (a: string) => noteKey(a) as `local:${string}`;

/** Accounts that have settings or a log on this browser. */
async function listAccounts(): Promise<string[]> {
  const [sync, local] = await Promise.all([browser.storage.sync.get(null), browser.storage.local.get(null)]);
  const found = new Set<string>();
  for (const k of Object.keys(sync)) if (k.startsWith('settings:')) found.add(k.slice(9));
  for (const k of Object.keys(local)) if (k.startsWith('labellog:') || k.startsWith('inbox:')) found.add(k.slice(k.indexOf(':') + 1));
  return [...found].sort();
}

/** The settings of the account on show. */
let stored: Stored | null = null;
let unwatch: (() => void)[] = [];
/** The account that was asked for last: the one on show, or one whose settings are still being read. */
let wanted: string | null = null;

/** The page is about this account, once its settings were read: until then a click is for the one before. */
export async function selectAccount(a: string) {
  wanted = a;
  void storage.setItem('local:optionsAccount', a);
  const its = await new Promise<Stored>((read) => {
    const s: Stored = new Stored(browserKept(), () => {
      if (s === stored) show(s);
      else if (s.settingsKnown() && s.prefsKnown()) read(s);
    });
    s.use(a);
  });
  const [l, n, answer] = await Promise.all([storage.getItem<LabelChange[]>(lKey(a)), storage.getItem<unknown>(nKey(a)), storage.getItem<LabelAnswer>(labelsKey(a))]);
  // (Another one was named meanwhile.)
  if (wanted !== a) return its.stop();
  stored?.stop();
  for (const off of unwatch) off();
  stored = its;
  account.value = a;
  show(its);
  note.value = n;
  log.value = l ?? [];
  // (The filters and the run on show were the account's before.)
  filterList.value = sortJob.value = null;
  labels.value = answer?.labels ?? null;
  unwatch = [storage.watch<LabelChange[]>(lKey(a), (v) => (log.value = v ?? [])), storage.watch<LabelAnswer>(labelsKey(a), (v) => v?.labels && (labels.value = v.labels)), storage.watch<unknown>(nKey(a), (v) => (note.value = v))];
}

function show(s: Stored) {
  settings.value = s.settings();
  prefs.value = s.prefs();
}

/** The note of the inbox its tabs write (lib/app/inboxNote.ts). */
const note = signal<unknown>(null);

/** The labels of this account: those in its inbox, with Gmail's colour for each, and those the label picker read. */
export const knownLabels = computed(() => {
  const m = new Map<string, string>();
  for (const r of asNoted(note.value) ?? []) for (const l of r.labels) if (!CATEGORIES.has(l) && !m.get(l)) m.set(l, r.labelColors[l] ?? '');
  for (const l of notedLabels(note.value) ?? []) if (!m.has(l)) m.set(l, '');
  return m;
});

const INTENT = 'local:optionsIntent';

/** Show the account the panel opened us from. Where it named none: the one last shown here, else any we know. */
export async function init() {
  const [intent, last, known] = await Promise.all([storage.getItem<OptionsIntent>(INTENT), storage.getItem<string>('local:optionsAccount'), listAccounts()]);
  turnTo(intent);
  const pick = wanted ?? intent?.account ?? [last, known[0]].find((a) => a && known.includes(a));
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
  /** The part of the page that was asked for. Null: none by name. */
  page?: string | null;
  at: number;
}

/** The part of the page that a panel asked for a moment ago. (Loaded again later the page stays where it was.) */
function turnTo(i: OptionsIntent | null): void {
  if (i?.page && Date.now() - i.at < 10_000) location.hash = i.page;
}

/** Something of the page was asked for in a panel while the page is open: it goes to the account named there. */
export const followPanel = () =>
  storage.watch<OptionsIntent>(INTENT, (i) => {
    turnTo(i);
    if (i?.account && i.account !== wanted) void selectAccount(i.account);
  });

/** Everything a person set, as one file: this account's settings and the shared prefs. */
export function exportSettings(): string {
  return JSON.stringify({ kind: 'gmail-bundles-settings', version: 1, settings: settings.peek(), prefs: prefs.peek() }, null, 2);
}

/** The file has a value in this shape: what is not in it is the default. */
function fits(value: unknown, as: (v: unknown) => object): boolean {
  if (Array.isArray(value) || typeof value !== 'object') return false;
  const [there, read, none] = [value, as(value), as(null)].map((v) => new Map(Object.entries(v ?? {}).map(([k, x]) => [k, JSON.stringify(x)]))) as [Map<string, string>, Map<string, string>, Map<string, string>];
  // (Of a field in another shape nothing is read: the default stands, though the file says something else.)
  return [...none].every(([k, d]) => !there.has(k) || there.get(k) === read.get(k) || read.get(k) !== d);
}

/** The settings of a file in place of those there are. What it says when that could not be. */
export async function importSettings(text: string): Promise<string | null> {
  let data: { kind?: string; settings?: unknown; prefs?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    return 'That file is not a settings file.';
  }
  if (data?.kind !== 'gmail-bundles-settings' || !data.settings) return 'That file is not a settings file.';
  if (!fits(data.settings, asSettings) || !fits(data.prefs ?? {}, asPrefs)) return 'That settings file is damaged.';
  const its = stored;
  // (Whether the panel is folded is how it stands, and no setting of this page.)
  const { collapsed, ...look } = asPrefs(data.prefs);
  const kept =
    its !== null &&
    (await new Promise<boolean>((told) => its.setSettings(() => asSettings(data.settings), told))) &&
    (!data.prefs || (await new Promise<boolean>((told) => its.setPrefs(look, told))));
  return kept ? null : 'Chrome could not save these settings.';
}

/** (What is in the label log stays: how much of it is kept is no matter of this.) */
export function resetSettings() {
  const { width, collapsed, logMax } = prefs.peek();
  setSettings(asSettings(null));
  setPrefs({ ...asPrefs(null), width, collapsed, logMax });
}

/* ---------- what a tab of Gmail is asked for ---------- */

/** The longest a tab of Gmail takes to answer: it is through with what it does for us, and then reads what it is asked for. After that there is none that would. */
const ASK_MS = FREE_MS + LIST_MS;
/** So long it takes at most to change a label, once it is there. */
const CHANGE_MS = 45_000;

type Asked<R> = R extends unknown ? Omit<R, 'at' | 'until'> : never;

/** This account's tab of Gmail is asked for `what`, and has `ms` to answer (`is`: that is the answer). Null: there is none that did. One request at a time stands there, from whatever page of ours: the browser's locks see to that. */
const ask = async <R, A>(key: `local:${string}`, what: Asked<R>, answers: `local:${string}`, is: (v: A, at: number) => boolean, ms = ASK_MS): Promise<A | null> =>
  await navigator.locks.request(
    key,
    () =>
      new Promise<A | null>((done) => {
        const at = Date.now();
        const over = (v: A | null): void => (stop(), clearTimeout(timer), done(v));
        const stop = storage.watch<A>(answers, (v) => v && is(v, at) && over(v));
        const timer = setTimeout(() => over(null), ms);
        void storage.setItem(key, { ...what, at, until: at + ms });
      }),
  );

/** What was asked for and is not answered yet. Who asks for the same meanwhile hears of that. */
const open = new Map<string, Promise<unknown>>();
function once<A>(what: string, asks: () => Promise<A>): Promise<A> {
  const its = (open.get(what) as Promise<A> | undefined) ?? asks().finally(() => open.delete(what));
  open.set(what, its);
  return its;
}

/* ---------- Sort existing mail (lib/sort) ---------- */

export const filterList = signal<FilterList | null>(null);
export const sortJob = signal<SortJob | null>(null);
let unwatchSort: Array<() => void> = [];

/** Ask this account's Gmail tab to read its filters, and follow its answers. False: there is none that answers. */
export async function watchSort(): Promise<boolean> {
  const a = account.peek();
  unwatchSortState();
  if (!a) return true;
  const mine = (unwatchSort = [
    storage.watch<FilterList>(listKey(a), (v) => (filterList.value = v)),
    storage.watch<SortJob>(jobKey(a), (v) => (sortJob.value = v)),
  ]);
  const [l, j] = await Promise.all([storage.getItem<FilterList>(listKey(a)), storage.getItem<SortJob>(jobKey(a))]);
  // (Left, or asked again, meanwhile.)
  if (unwatchSort !== mine) return true;
  filterList.value = l;
  sortJob.value = j;
  if (j?.state === 'running' && Date.now() - j.at <= STALE_MS) return true;
  return !!(await once(listKey(a), () => ask<SortReq, FilterList>(reqKey(a), { kind: 'list' }, listKey(a), (v, at) => v.at >= at)));
}

export function unwatchSortState() {
  unwatchSort.forEach((u) => u());
  unwatchSort = [];
}

export function runSort(ids: string[]) {
  const a = account.peek();
  if (a) void once(jobKey(a), () => ask<SortReq, SortJob>(reqKey(a), { kind: 'run', ids }, jobKey(a), (v, at) => v.at >= at));
}

export function stopSort() {
  const a = account.peek();
  if (a) void storage.setItem<SortReq>(reqKey(a), { kind: 'stop', at: Date.now(), until: 0 });
}

/* ---------- the labels (lib/labels) ---------- */

/** As Gmail had them when a tab of it last said so. Null: none did yet. */
export const labels = signal<Label[] | null>(null);

/** A tab of Gmail is asked for the labels, or to change one. */
export async function askLabels(what: Asked<LabelReq>): Promise<LabelAnswer | null> {
  const a = account.peek();
  if (!a) return null;
  const asks = (ms: number) => ask<LabelReq, LabelAnswer>(labelReqKey(a), what, labelsKey(a), (v, at) => v.to === at, ELSE_MS + ms);
  return what.kind === 'list' ? once(labelsKey(a), () => asks(ASK_MS)) : asks(FREE_MS + CHANGE_MS);
}
