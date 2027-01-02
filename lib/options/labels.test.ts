// @vitest-environment happy-dom
/** The labels on the options page (ui/options/App.tsx), over a storage made for the test: what is asked of Gmail's tab (lib/labels/protocol.ts), and what the page makes of its answers. */
import { h, render } from 'preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FREE_MS } from '../app/sorting';
import { Locks } from '../fakepage/locks';
import { ELSE_MS } from '../labels/protocol';
import { LIST_MS } from '../sort/protocol';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));
vi.stubGlobal('browser', kept.areas);
vi.stubGlobal('scrollTo', () => {});

const ME = 'me@example.com';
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

beforeEach(() => {
  kept.clear();
  answered = 0;
  Object.defineProperty(navigator, 'locks', { configurable: true, value: new Locks().of({}) });
});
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
let answered = 0;
/** The tab answers what it was asked last, as soon as it is. */
const answers = async (more: { error?: string; saved?: boolean } = {}, there: There | null = THERE) => {
  while (!(req()?.at > answered)) await rest();
  answered = req().at;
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
const key = async (k: string, more: KeyboardEventInit = {}) => {
  $('.edit input')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
  await rest();
};
/** Where the focus is: a label, or what else says so. */
const at = () => (document.activeElement as HTMLElement).title || document.activeElement!.textContent!.trim();
/** The page is open, with the labels as they were last, and the tab is asked for them. */
const begin = async (there = THERE) => {
  kept.values.set(`local:labels:${ME}`, { to: 1, at: 1, labels: there.map(([path, color]) => ({ path, color, listed: true })) });
  await press();
  await open('labels');
};
const start = async (there = THERE) => {
  await press();
  await open('labels');
  await answers({}, there);
};

it('is where the page opens when a panel asks for it, also while it is open on something else', async () => {
  await press('labels');
  await open();
  await vi.waitFor(() => expect([said('h2'), said('.empty')]).toEqual([['Labels'], ['Reading your labels from Gmail…']]));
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
  expect(req()).toEqual({ kind: 'save', at: expect.any(Number), until: expect.any(Number), from: 'Finance/Acme', path: 'Finance/Bolt' });
  expect([said('.edit .btn.filled'), $<HTMLFieldSetElement>('.edit fieldset')!.disabled]).toEqual([['Saving…'], true]);
});

it('has a color that is none of the usual ones among them, chosen, and still there once another was tried', async () => {
  await start([['Finance', '#123456'], ['Projects', '#1e53b8']]);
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

it('says what Gmail does not take, and closes once it has done it', async () => {
  await start();
  await pick('Projects/Acme');
  await type('Bolt');
  await save();
  await answers({ error: 'That name is taken.' });
  expect([said('.wrong'), $<HTMLInputElement>('.edit input')!.value]).toEqual([['That name is taken.'], 'Bolt']);
  await save();
  await answers({ saved: true });
  expect([said('.wrong'), $('.edit')]).toEqual([[], null]);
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

it('asks before a label goes, with the names of all that go', async () => {
  await start();
  await pick('Projects/Acme');
  const was = req().at;
  await click($('.edit .btn.danger'));
  expect([req().at, said('dialog h2'), said('dialog li')]).toEqual([was, ['Delete “Acme”?'], ['Old']]);
  await click($('dialog .btn.text'));
  expect([req().at, $('dialog')]).toEqual([was, null]);
  await click($('.edit .btn.danger'));
  await click($('dialog .btn.gone'));
  expect(req()).toEqual({ kind: 'remove', at: expect.any(Number), until: expect.any(Number), all: ['Projects/Acme', 'Projects/Acme/Old'] });
  await answers({}, THERE.slice(0, 3));
  expect([tree(), $('.edit')]).toEqual([['Finance', 'Finance/Acme', 'Projects'], null]);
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

it('asks whether a label goes also where it turns out meanwhile that it is gone', async () => {
  await begin();
  await pick('Projects/Acme');
  await click($('.edit .btn.danger'));
  await answers({}, THERE.slice(0, 3));
  expect([said('dialog h2'), said('dialog li'), tree()]).toEqual([['Delete “Acme”?'], ['Old'], ['Finance', 'Finance/Acme', 'Projects']]);
  await click($('dialog .btn.text'));
  expect($('dialog')).toBeNull();
});

it('changes and deletes while the labels are still being read', async () => {
  await begin();
  await pick('Finance/Acme');
  await type('Bolt');
  await save();
  expect($<HTMLFieldSetElement>('.edit fieldset')!.disabled).toBe(true);
  await answers();
  expect([req().kind, $<HTMLFieldSetElement>('.edit fieldset')!.disabled]).toEqual(['save', true]);
  await answers({ saved: true });
  await pick('Finance/Acme');
  await click($('.edit .btn.danger'));
  await click($('dialog .btn.gone'));
  expect([req().kind, $<HTMLFieldSetElement>('.edit fieldset')!.disabled]).toEqual(['remove', true]);
});

it('sends what the user changed and nothing else, also where Gmail has it another way by then', async () => {
  await begin();
  await pick('Finance');
  await answers({}, [['Finance', '#d93025'], ...THERE.slice(1)]);
  expect($('.tints [aria-pressed="true"]')!.getAttribute('aria-label')).toBe('#d93025');
  await type('Money');
  await save();
  expect(req()).toEqual({ kind: 'save', at: expect.any(Number), until: expect.any(Number), from: 'Finance', path: 'Money' });
});

it('reads them once more where a change was made and the tab cannot say how they are now', async () => {
  await start();
  await pick('Finance');
  await type('Money');
  await save();
  await answers({ saved: true }, null);
  expect([$('.edit'), req().kind, tree()]).toEqual([null, 'list', THERE.map(([p]) => p)]);
  await answers({}, [['Money', null]]);
  expect(tree()).toEqual(['Money']);
});

it('has the focus where the form was: on the label, on the one in its place, or on the button for a new one', async () => {
  await start();
  await pick('Finance/Acme');
  await key('Escape');
  expect([$('.edit'), at()]).toEqual([null, 'Finance/Acme']);
  await pick('Finance/Acme');
  await type('Bolt');
  await save();
  await answers({ saved: true }, [THERE[0]!, ['Finance/Bolt', null], ...THERE.slice(2)]);
  expect(at()).toBe('Finance/Bolt');
  for (const [path, left, next] of [['Projects/Acme', 3, 'Projects'], ['Finance', 2, 'Projects'], ['Projects', 0, 'New label']] as const) {
    await pick(path);
    await click($('.edit .btn.danger'));
    await click($('dialog .btn.gone'));
    await answers({}, left === 2 ? [['Projects', null]] : THERE.slice(0, left));
    expect(at()).toBe(next);
  }
  await click($('.btn.new'));
  await key('Escape');
  expect(at()).toBe('New label');
});

it('leaves Escape to the input method while it has a syllable open', async () => {
  await start();
  await pick('Finance/Acme');
  await key('Escape', { isComposing: true });
  expect($('.edit')).not.toBeNull();
});

it('asks once, however often the user comes by meanwhile', async () => {
  vi.useFakeTimers();
  await press();
  await open('labels');
  await rest(200);
  const was = req().at;
  for (const to of ['keys', 'labels', 'keys', 'labels']) {
    location.hash = to;
    window.dispatchEvent(new Event('hashchange'));
    await rest(200);
  }
  expect([req().at, said('.empty')]).toEqual([was, ['Reading your labels from Gmail…']]);
  await rest(ELSE_MS + FREE_MS + LIST_MS);
  expect(said('.empty')[0]).toMatch(/^Open Gmail/);
});

it('has what one page asks for wait until the tab is through with what another one asked for', async () => {
  const page = async () => {
    vi.resetModules();
    const store = await import('./store');
    await store.selectAccount(ME);
    return store;
  };
  const [one, two] = [await page(), await page()];
  const saved = one.askLabels({ kind: 'save', from: 'Finance', path: 'Money' });
  await rest();
  const listed = two.askLabels({ kind: 'list' });
  await rest();
  expect(req().kind).toBe('save');
  await answers({ saved: true });
  expect([(await saved)!.saved, req().kind]).toEqual([true, 'list']);
  await answers();
  expect((await listed)!.labels).toHaveLength(THERE.length);
});
