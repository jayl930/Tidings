// @vitest-environment happy-dom
/** The options page as the user has it before them (ui/options/App.tsx), over a storage made for the test: whose settings it shows and changes, and what a press on it does. */
import { h, render } from 'preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));
vi.stubGlobal('browser', kept.areas);
vi.stubGlobal('scrollTo', () => {});

const ME = 'me@example.com';
const settingsOf = (a: string) => `sync:settings:${a}`;
const mine = () => kept.values.get(settingsOf(ME)) as Record<string, unknown> | undefined;
const rest = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
/** What is said there, top to bottom. */
const said = (sel: string) => $$(sel).map((x) => x.textContent!.trim());

/** The page is opened on this section, as if for the first time. */
async function open(section = 'general') {
  vi.resetModules();
  const { App } = await import('../../ui/options/App');
  location.hash = section;
  render(h(App, {}), document.body);
  await rest();
}
/** Settings is pressed in the panel of this account. */
const press = async (account: string | null) => {
  await kept.storage.setItem('local:optionsIntent', { account, at: Date.now() });
  await rest();
};

beforeEach(() => kept.clear());
afterEach(() => {
  render(null, document.body);
  vi.useRealTimers();
});

const OLD = 'old@example.com';
const HIDE_DONE = () => $$('label.row').find((l) => l.textContent!.includes('Hide bundles that are done'))!.querySelector('input')!;

it('shows the account the panel named, though nothing of it was ever kept, names it, and writes to no other', async () => {
  kept.values.set(settingsOf(OLD), { pinned: ['OldPin'] });
  kept.values.set('local:optionsAccount', OLD);
  await press(ME);
  await open('bundles');
  expect([said('.who'), $('.who')!.title, said('.items .grow')]).toEqual([[ME], ME, []]);
  HIDE_DONE().click();
  await rest();
  expect([mine(), kept.values.get(settingsOf(OLD))]).toEqual([{ hideDone: false }, { pinned: ['OldPin'] }]);
});

it('goes to the account a panel names later, and is about the one before until its settings were read', async () => {
  kept.values.set(settingsOf(OLD), { pinned: ['OldPin'] });
  await press(OLD);
  await open('bundles');
  kept.slow.add(settingsOf(ME));
  await press(ME);
  expect([said('.who'), said('.items .grow')]).toEqual([[OLD], ['OldPin']]);
  // Asked for once more it is the one that stays, though the other is read after it.
  await press(OLD);
  kept.go();
  await rest();
  expect(said('.who')).toEqual([OLD]);
  await press(ME);
  expect([said('.who'), said('.items .grow')]).toEqual([[ME], []]);
  HIDE_DONE().click();
  await rest();
  expect([mine(), kept.values.get(settingsOf(OLD))]).toEqual([{ hideDone: false }, { pinned: ['OldPin'] }]);
});

it('has nothing to show or to write before any account is known, and fills once a panel names one', async () => {
  await open('bundles');
  expect([said('h2'), said('.who'), kept.writes]).toEqual([['Nothing here yet'], [], []]);
  await press(ME);
  expect([said('h2'), said('.who')]).toEqual([['Bundles'], [ME]]);
});

it('where no account is named it is the one shown last, or else any there is', async () => {
  for (const a of ['a@example.com', OLD]) kept.values.set(settingsOf(a), {});
  await press(null);
  kept.values.set('local:optionsAccount', OLD);
  await open();
  expect(said('.who')).toEqual([OLD]);
  render(null, document.body);
  kept.values.set('local:optionsAccount', 'gone@example.com');
  await open();
  expect(said('.who')).toEqual(['a@example.com']);
});
