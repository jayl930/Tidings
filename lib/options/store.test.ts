/** What the options page changes, over what is kept: its own fields, for the account on show, and nothing else. */
import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS } from '../app/stored';
import { DEFAULT_PANEL } from '../core/panel';

const kept = vi.hoisted(() => {
  const values = new Map<string, unknown>();
  const watchers = new Set<{ key: string; fn: (v: unknown) => void }>();
  const slow = new Set<string>();
  const waits: (() => void)[] = [];
  return {
    values,
    writes: [] as string[],
    slow,
    /** What was slow to be read is read. */
    go: () => (slow.clear(), waits.splice(0).forEach((w) => w())),
    clear: () => [values, watchers, slow].forEach((x) => x.clear()),
    storage: {
      getItem: async (key: string) => {
        if (slow.has(key)) await new Promise<void>((w) => waits.push(w));
        return structuredClone(values.get(key) ?? null);
      },
      setItem: async (key: string, value: unknown) => {
        kept.writes.push(key);
        values.set(key, structuredClone(value));
        for (const w of watchers) if (w.key === key) w.fn(structuredClone(value));
      },
      watch: (key: string, fn: (v: unknown) => void) => {
        const w = { key, fn };
        watchers.add(w);
        return () => watchers.delete(w);
      },
    },
  };
});
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));

const { account, exportSettings, importSettings, prefs, resetSettings, selectAccount, setPrefs, setSettings, settings } = await import('./store');

const [A, B] = ['a@example.com', 'b@example.com'].map((a) => `sync:settings:${a}`) as [string, string];
const PREFS = 'sync:prefs';
const rest = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  kept.clear();
  kept.values.set(A, { pinned: ['Work'], include: { Work: ['x'] } });
  kept.values.set(B, { pinned: ['Home'] });
  await selectAccount('a@example.com');
  kept.writes.length = 0;
});

it('a change is of its own fields: what a tab changes at that moment stays, and so does what this page knows nothing of', async () => {
  setPrefs({ autoAdvance: false });
  void kept.storage.setItem(PREFS, { collapsed: true });
  setSettings({ hidden: ['News'] });
  await rest();
  expect(kept.values.get(PREFS)).toEqual({ collapsed: true, autoAdvance: false });
  expect(kept.values.get(A)).toEqual({ pinned: ['Work'], hidden: ['News'], include: { Work: ['x'] } });
  expect([prefs.value.collapsed, prefs.value.autoAdvance, settings.value.hidden]).toEqual([true, false, ['News']]);
});

it('until the settings of another account were read, the page is about the one before, and so is a click', async () => {
  kept.slow.add(B);
  const there = selectAccount('b@example.com');
  await rest();
  expect([account.value, settings.value.pinned]).toEqual(['a@example.com', ['Work']]);
  setSettings({ pinned: [...settings.value.pinned, 'News'] });
  await rest();
  kept.go();
  await there;
  expect([account.value, settings.value.pinned]).toEqual(['b@example.com', ['Home']]);
  expect([kept.values.get(A), kept.values.get(B)]).toEqual([{ pinned: ['Work', 'News'], include: { Work: ['x'] } }, { pinned: ['Home'] }]);
});

it('a file of settings is taken in whole, and what is damaged in it is the default', async () => {
  const file = exportSettings();
  setSettings({ pinned: [], countMode: 'unread' });
  setPrefs({ width: 300 });
  expect(importSettings(file)).toBeNull();
  await rest();
  expect([settings.value.pinned, settings.value.countMode, prefs.value.width]).toEqual([['Work'], 'all', 264]);
  expect(importSettings(JSON.stringify({ ...JSON.parse(file), settings: { home: 'no list' }, prefs: { width: 'wide' } }))).toBeNull();
  await rest();
  expect([settings.value.home.map((s) => s.id), prefs.value.width]).toEqual([['starred', 'important'], 264]);
  expect((kept.values.get(A) as { include: unknown }).include).toEqual({ Work: ['x'] });
  for (const bad of ['{', '{}', 'null', JSON.stringify({ ...JSON.parse(file), settings: null })]) expect(importSettings(bad)).toBe('That file is not a settings file.');
  expect(importSettings(JSON.stringify({ ...JSON.parse(file), settings: { pinned: 'Work' } }))).toBe('That settings file is damaged.');
});

it('all as it was at first, but for the panel as it stands', async () => {
  setPrefs({ width: 300, collapsed: true, keysOff: ['archive'], logMax: 100 });
  setSettings({ pinned: [], nested: 'parent' });
  resetSettings();
  await rest();
  expect(prefs.value).toMatchObject({ width: 300, collapsed: true, keysOff: [], logMax: 3000 });
  expect(settings.value).toMatchObject({ pinned: [], nested: 'leaf' });
});

/** As the options page of 1.0.484 wrote them: all it had read, with what it changed over it. */
const WRITTEN = {
  settings: {
    pinned: ['Team/Plans', 'Work', '업무'],
    hidden: ['News'],
    countMode: 'unread',
    showNoLabel: false,
    hideDone: false,
    nested: 'parent',
    home: [
      { id: 'important', name: 'Important', query: 'is:important in:inbox' },
      { id: 's1abc', name: 'Mine', query: '' },
    ],
    homeLayout: 'list',
    labelForms: { Work: 'work' },
    include: { Work: [{ id: 'thread-f:1' }] },
  },
  prefs: { width: 312, collapsed: true, autoCollapse: false, autoAdvance: false, hideEmptyPane: false, markReadOnOpen: false, keysOff: ['archive', 'pin'], logOn: false, logMax: 500 },
};

it('settings and layout as 1.0.484 wrote them are read as they stand, and a change leaves all the rest of them', async () => {
  const { include, labelForms, ...shown } = WRITTEN.settings;
  kept.values.set(A, WRITTEN.settings);
  kept.values.set(PREFS, WRITTEN.prefs);
  await selectAccount('a@example.com');
  expect([settings.value, prefs.value]).toEqual([shown, WRITTEN.prefs]);
  setSettings({ hideDone: true });
  setPrefs({ width: 320 });
  await rest();
  expect([kept.values.get(A), kept.values.get(PREFS)]).toEqual([{ ...shown, hideDone: true, include, labelForms }, { ...WRITTEN.prefs, width: 320 }]);
});

it.each([
  ['nothing was ever set', undefined, undefined],
  ['a label was pinned in a tab, and the panel folded', { pinned: ['Work'] }, { collapsed: true }],
  ['they are from before some of the options', { pinned: ['Work'], hidden: [], countMode: 'all', showNoLabel: true, home: [] }, { width: 208, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true }],
])('where %s, the rest is the default, and reading writes nothing', async (_, s, p) => {
  if (s) kept.values.set(A, s);
  else kept.values.delete(A);
  if (p) kept.values.set(PREFS, p);
  kept.writes.length = 0;
  await selectAccount('a@example.com');
  await rest();
  expect(settings.value).toEqual({ ...DEFAULT_PANEL, ...s });
  expect(prefs.value).toEqual({ ...DEFAULT_PREFS, ...p });
  expect(kept.writes).toEqual(['local:optionsAccount']);
});
