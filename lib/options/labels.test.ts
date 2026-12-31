// @vitest-environment happy-dom
/** The labels on the options page (ui/options/App.tsx), over a storage made for the test: what is asked of Gmail's tab (lib/labels/protocol.ts), and what the page makes of its answers. */
import { h, render } from 'preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FREE_MS } from '../app/sorting';
import { ELSE_MS } from '../labels/protocol';
import { LIST_MS } from '../sort/protocol';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));
vi.stubGlobal('browser', kept.areas);
vi.stubGlobal('scrollTo', () => {});

const ME = 'me@example.com';
const mine = () => kept.values.get(`sync:settings:${ME}`) as Record<string, unknown>;
const real = setTimeout;
const rest = (ms = 20): Promise<unknown> => (setTimeout === real ? new Promise((r) => real(r, ms)) : vi.advanceTimersByTimeAsync(ms));
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
const said = (sel: string) => $$(sel).map((x) => x.textContent!.trim());

async function open(section = 'general') {
  vi.resetModules();
  const { App } = await import('../../ui/options/App');
  location.hash = section;
  render(h(App, {}), document.body);
  await rest();
}
/** "Settings" or "Manage labels" is pressed in the panel. */
const press = async (page: string | null = null) => {
  await kept.storage.setItem('local:optionsIntent', { account: ME, page, at: Date.now() });
  await rest();
};

beforeEach(() => kept.clear());
afterEach(() => {
  render(null, document.body);
  vi.useRealTimers();
});

interface Req {
  kind: string;
  at: number;
}
const req = () => kept.values.get(`local:labelReq:${ME}`) as Req;
type There = readonly (readonly [path: string, color: string | null])[];
const THERE: There = [['Finance', '#1e53b8'], ['Finance/Acme', null], ['Projects', null], ['Projects/Acme', null], ['Projects/Acme/Old', null]];
/** The tab answers what it was asked last. */
const answers = async (more: { error?: string; saved?: boolean } = {}, there: There | null = THERE) => {
  await kept.storage.setItem(`local:labels:${ME}`, { to: req().at, at: Date.now(), labels: there && there.map(([path, color]) => ({ path, color, listed: true })), ...more });
  await rest();
};
const tree = () => $$('.tree .nm').map((x) => x.title);
const click = async (el: HTMLElement | null) => {
  el!.click();
  await rest();
};
const pick = (path: string) => click($$('.tree .nm').find((x) => x.title === path)!);
const type = async (text: string) => {
  const f = $<HTMLInputElement>('.edit input')!;
  f.value = text;
  f.dispatchEvent(new Event('input', { bubbles: true }));
  await rest();
};
const save = () => click($('.edit .btn.filled'));
const start = async (settings: object = {}, there = THERE) => {
  kept.values.set(`sync:settings:${ME}`, settings);
  await press();
  await open('labels');
  await answers({}, there);
};

it('is where the page opens when a panel asks for it, also while it is open on something else', async () => {
  await press('labels');
  await open();
  expect([said('h2'), said('.empty')]).toEqual([['Labels'], ['Reading your labels from Gmail…']]);
  await answers();
  expect(tree()).toEqual(THERE.map(([p]) => p));
  location.hash = 'keys';
  await rest();
  await press('labels');
  expect(said('h2')).toEqual(['Labels']);
});

it('asks Gmail only for what is to be another way than before', async () => {
  await start();
  await pick('Finance/Acme');
  const was = req().at;
  await save();
  expect([req().at, $('.edit')]).toEqual([was, null]);
  await pick('Finance/Acme');
  await type('Bolt');
  await save();
  expect(req()).toEqual({ kind: 'save', at: expect.any(Number), from: 'Finance/Acme', path: 'Finance/Bolt' });
  expect([said('.edit .btn.filled'), $<HTMLFieldSetElement>('.edit fieldset')!.disabled]).toEqual([['Saving…'], true]);
});

it('has a color that is none of the usual ones among them, chosen, and still there once another was tried', async () => {
  await start({}, [['Finance', '#123456'], ['Projects', '#1e53b8']]);
  const tints = () => $$('.tints button');
  const chosen = () => tints().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute('aria-label'));
  await pick('Projects');
  const usual = tints().length;
  expect(chosen()).toEqual(['#1e53b8']);
  await pick('Finance');
  expect([tints().length, chosen()]).toEqual([usual + 1, ['#123456']]);
  await click(tints()[0]!);
  expect([tints().length, chosen()]).toEqual([usual + 1, ['#e7e7e7']]);
  const was = req().at;
  await click(tints().at(-1)!);
  await save();
  expect([req().at, $('.edit')]).toEqual([was, null]);
});

it('does not send Gmail a name it could not have', async () => {
  await start();
  const was = req().at;
  await pick('Projects/Acme');
  await type(' ');
  await save();
  expect(said('.wrong')[0]).toMatch(/Give the label a name/);
  await type('a/b');
  await save();
  expect(said('.wrong')[0]).toMatch(/cannot have a/);
  await click($('.btn.new'));
  await type('finance');
  await save();
  expect([said('.wrong'), req().at]).toEqual([['There is a label with this name already.'], was]);
});

it('has what is pinned and hidden go along with a label, once Gmail has done it and not before', async () => {
  await start({ pinned: ['Projects/Acme', 'Finance/Acme'], hidden: ['Projects/Acme/Old'] });
  const its = () => [mine().pinned, mine().hidden];
  await pick('Projects/Acme');
  await type('Bolt');
  await save();
  await answers({ error: 'That name is taken.' });
  expect([its(), said('.wrong')]).toEqual([[['Projects/Acme', 'Finance/Acme'], ['Projects/Acme/Old']], ['That name is taken.']]);
  await save();
  await answers({ saved: true });
  expect([its(), $('.edit')]).toEqual([[['Projects/Bolt', 'Finance/Acme'], ['Projects/Bolt/Old']], null]);
});

it('says what went wrong also where the label is not in the list any more, and keeps the list where the tab does not know how it is now', async () => {
  await start();
  await pick('Finance/Acme');
  await type('Bolt');
  await save();
  await answers({ saved: true, error: 'The color was not set.' });
  expect([said('.wrong'), $('.edit')]).toEqual([['The color was not set.'], null]);
  await pick('Projects/Acme');
  await type('Bolt');
  await save();
  await answers({ error: 'Not here.' }, null);
  expect([said('.wrong'), tree(), !!$('.edit')]).toEqual([['Not here.'], THERE.map(([p]) => p), true]);
});

it('asks before a label goes, with the names of all that go, and takes them out of what is pinned', async () => {
  await start({ pinned: ['Projects/Acme/Old', 'Finance/Acme'] });
  await pick('Projects/Acme');
  const was = req().at;
  await click($('.edit .btn.danger'));
  expect([req().at, said('dialog h2'), said('dialog li')]).toEqual([was, ['Delete “Acme”?'], ['Old']]);
  await click($('dialog .btn.text'));
  expect([req().at, $('dialog')]).toEqual([was, null]);
  await click($('.edit .btn.danger'));
  await click($('dialog .btn.gone'));
  expect(req()).toEqual({ kind: 'remove', at: expect.any(Number), all: ['Projects/Acme', 'Projects/Acme/Old'] });
  await answers({}, THERE.slice(0, 3));
  expect([mine().pinned, tree()]).toEqual([['Finance/Acme'], ['Finance', 'Finance/Acme', 'Projects']]);
});

it('says that Gmail is to be opened where no tab of it answers, and asks again when the user is back', async () => {
  vi.useFakeTimers();
  await press();
  await open('labels');
  await rest(ELSE_MS + FREE_MS + LIST_MS + 1000);
  expect(said('.empty')[0]).toMatch(/^Open Gmail for me@example.com in a tab/);
  const was = req().at;
  document.dispatchEvent(new Event('visibilitychange'));
  await rest();
  expect(req().at).toBeGreaterThan(was);
  await answers();
  expect([tree().length, said('.empty')]).toEqual([5, []]);
});
