/** What the options page changes, over what is kept: its own fields, for the account on show, and nothing else. */
import { beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS } from '../app/stored';
import { DEFAULT_PANEL } from '../core/panel';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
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

it('a file of settings is taken in whole: what it lacks is the default, and with anything in it damaged nothing is taken', async () => {
  const file = exportSettings();
  setSettings({ pinned: [], countMode: 'unread' });
  setPrefs({ width: 300, collapsed: true });
  expect(await importSettings(file)).toBeNull();
  // (Whether the panel is folded is not of the file.)
  expect([settings.value.pinned, settings.value.countMode, prefs.value.width, prefs.value.collapsed]).toEqual([['Work'], 'all', 264, true]);
  const withThis = (more: object) => importSettings(JSON.stringify({ ...JSON.parse(file), ...more }));
  const damaged: object[] = [{ settings: { pinned: 'Work' } }, { settings: [] }, { settings: { home: 'no list' } }, { settings: { home: [{ id: 'a', name: 'A' }] } }, { settings: { nested: 'both' } }, { prefs: { width: 'wide' } }, { prefs: { autoAdvance: null } }, { prefs: 'none' }];
  for (const bad of damaged) expect([bad, await withThis(bad)]).toEqual([bad, 'That settings file is damaged.']);
  expect([settings.value.pinned, prefs.value.width]).toEqual([['Work'], 264]);
  // As a version before some of the options wrote it, and with one this version does not know.
  expect(await withThis({ settings: { countMode: 'unread', labelForms: {} }, prefs: { width: 500 } })).toBeNull();
  expect([settings.value.countMode, settings.value.pinned, settings.value.home.map((s) => s.id), prefs.value.width]).toEqual(['unread', [], ['starred', 'important'], 440]);
  expect((kept.values.get(A) as { include: unknown }).include).toEqual({ Work: ['x'] });
  for (const bad of ['{', '{}', 'null', JSON.stringify({ ...JSON.parse(file), settings: null })]) expect(await importSettings(bad)).toBe('That file is not a settings file.');
});

it('a file the browser does not keep is not said to be taken in', async () => {
  const file = exportSettings();
  for (const key of [A, PREFS]) {
    setSettings({ countMode: 'unread' });
    setPrefs({ width: 300 });
    await rest();
    kept.refused.add(key);
    expect(await importSettings(file)).toBe('Chrome could not save these settings.');
    kept.refused.clear();
  }
});

it('a file from before the extension had its name comes in', async () => {
  expect(await importSettings('{"kind":"gmail-bundles-settings","version":1,"settings":{"pinned":["Mine"],"hidden":[]},"prefs":{"width":300}}')).toBeNull();
  expect([kept.values.get(A), prefs.value.width]).toMatchObject([{ pinned: ['Mine'] }, 300]);
});

it('all as it was at first, but for the panel as it stands and how much of the label log is kept', async () => {
  setPrefs({ width: 300, collapsed: true, keysOff: ['archive'], logMax: 100 });
  setSettings({ pinned: [], nested: 'parent' });
  resetSettings();
  await rest();
  expect(prefs.value).toMatchObject({ width: 300, collapsed: true, keysOff: [], logMax: 100 });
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
  // (What came after it has its default.)
  expect([settings.value, prefs.value]).toEqual([shown, { ...WRITTEN.prefs, views: ['sent', 'drafts'] }]);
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
