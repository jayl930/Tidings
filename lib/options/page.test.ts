// @vitest-environment happy-dom
/** The options page as the user has it before them (ui/options/App.tsx), over a storage made for the test: whose settings it shows and changes, and what a press on it does. */
import { h, render } from 'preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));
vi.stubGlobal('browser', kept.areas);
vi.stubGlobal('scrollTo', () => {});
// (Preact takes an event for the browser's own where the element knows it; happy-dom's know none of a drag.)
for (const e of ['ondragstart', 'ondragover', 'ondragend']) Object.defineProperty(HTMLElement.prototype, e, { value: null, configurable: true });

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

const noteOf = (a: string) => `local:inbox:${a}`;
const row = (id: string, labels: string[], labelColors: Record<string, string> = {}) => ({ id: '#' + id, unread: true, important: false, senders: [], labels, labelColors, subject: '' });
/** What can be picked there: "Pin a label" or "Hide a label". */
const offered = (verb: string) => said(`select[aria-label="${verb} a label"] option`).slice(1);
const choose = async (verb: string, label: string) => {
  const s = $<HTMLSelectElement>(`select[aria-label="${verb} a label"]`)!;
  s.value = label;
  s.dispatchEvent(new Event('change', { bubbles: true }));
  await rest();
};

it("offers the inbox's labels and all the picker has read of Gmail's, and gains new ones while it is open", async () => {
  await kept.storage.setItem(noteOf(ME), { at: 1, rows: [row('1', ['Work', 'Updates'], { Work: 'rgb(1, 2, 3)' })], labels: ['Quiet/Later', 'Work'] });
  await press(ME);
  await open('bundles');
  expect([offered('Pin'), offered('Hide')]).toEqual([['Quiet/Later', 'Work'], ['Quiet/Later', 'Work']]);
  // A note from before there was a list of them in it.
  await kept.storage.setItem(noteOf(ME), { at: 2, rows: [row('1', ['Work']), row('2', ['Fresh'])] });
  await rest();
  expect(offered('Pin')).toEqual(['Fresh', 'Work']);
});

it('with a bundle per top label it offers those, to pin and to hide', async () => {
  kept.values.set(settingsOf(ME), { nested: 'parent' });
  await kept.storage.setItem(noteOf(ME), { at: 1, rows: [row('1', ['Clients/Acme', 'Clients/Beta', 'Work'])] });
  await press(ME);
  await open('bundles');
  expect([offered('Pin'), offered('Hide')]).toEqual([['Clients', 'Work'], ['Clients', 'Work']]);
  await choose('Hide', 'Clients');
  expect([mine(), offered('Pin'), offered('Hide')]).toEqual([{ nested: 'parent', hidden: ['Clients'] }, ['Work'], ['Work']]);
});

it('with a bundle per top label Pinned is what the panel has: a row for each, added, moved and removed with all that is pinned under it', async () => {
  const pinned = ['Clients/Acme', 'Work', 'Clients/Beta'];
  kept.values.set(settingsOf(ME), { nested: 'parent', pinned });
  await kept.storage.setItem(noteOf(ME), { at: 1, rows: [row('1', ['Clients/Acme', 'Work', 'News/Daily'])] });
  await press(ME);
  await open('bundles');
  expect([said('.items .grow'), offered('Pin'), offered('Hide')]).toEqual([['Clients', 'Work'], ['News'], ['News']]);
  $('[aria-label="Move Clients down"]')!.click();
  await rest();
  expect([said('.items .grow'), mine()!.pinned]).toEqual([['Work', 'Clients'], ['Work', 'Clients/Acme', 'Clients/Beta']]);
  await choose('Pin', 'News');
  $('[aria-label="Remove Clients"]')!.click();
  await rest();
  expect([said('.items .grow'), mine()!.pinned]).toEqual([['Work', 'News'], ['Work', 'News']]);
});

/** What the browser says of a drag. `end`: how it ended ("none": Escape). */
const dragged = (type: string, li: HTMLElement, end = 'move') => {
  const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { dropEffect: end, setData: () => {} } });
  li.dispatchEvent(e);
  return e;
};

it('keeps the order of a drag once, on letting go, and leaves it as it was where the drag was called off', async () => {
  const pinned = ['A', 'B', 'C', 'D'];
  kept.values.set(settingsOf(ME), { pinned });
  await press(ME);
  await open('bundles');
  const li = (l: string) => $$('.items li').find((x) => x.querySelector('.grow')!.textContent === l)!;
  const shown = () => said('.items .grow').join('');
  const drag = async (end?: string) => {
    dragged('dragstart', li('A'));
    await rest();
    for (const over of ['B', 'C', 'D', 'C']) {
      dragged('dragover', li(over));
      await rest();
    }
    // (Anywhere on the page it can be let go of.)
    expect([shown(), mine()!.pinned, dragged('dragover', document.body).defaultPrevented, dragged('dragenter', li('A')).defaultPrevented]).toEqual(['BACD', pinned, true, true]);
    dragged('dragend', li('A'), end);
    await rest();
  };
  const writes = () => kept.writes.filter((k) => k === settingsOf(ME)).length;
  await drag('none');
  expect([shown(), writes(), dragged('dragover', document.body).defaultPrevented]).toEqual(['ABCD', 0, false]);
  await drag();
  expect([shown(), mine()!.pinned, writes()]).toEqual(['BACD', ['B', 'A', 'C', 'D'], 1]);
});

/** What has the focus, by its name. */
const focus = () => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent;
/** A control is gone to and pressed, by the keyboard. */
const use = async (name: string) => {
  const b = $(`[aria-label="${name}"]`)!;
  b.focus();
  b.click();
  await rest();
};
const key = async (key: string, more: KeyboardEventInit = {}) => {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
  await rest();
};

it('the focus stays with a row that is moved, on its other button once that one is off, and on what is left after one was removed', async () => {
  kept.values.set(settingsOf(ME), { pinned: ['A', 'B', 'C'], home: ['P', 'Q', 'R'].map((name) => ({ id: name, name, query: name })) });
  await press(ME);
  for (const [section, [a, b, c]] of [['bundles', ['A', 'B', 'C']], ['home', ['P', 'Q', 'R']]] as const) {
    await open(section);
    const went = [];
    for (const name of [`Move ${a} down`, `Move ${a} down`, `Move ${a} up`, `Move ${a} up`, `Remove ${b}`, `Remove ${c}`]) {
      await use(name);
      went.push(focus());
    }
    expect(went).toEqual([`Move ${a} down`, `Move ${a} up`, `Move ${a} up`, `Move ${a} down`, `Remove ${c}`, section === 'home' ? 'Gmail search' : `Remove ${a}`]);
    render(null, document.body);
  }
  kept.values.set(settingsOf(ME), { pinned: ['A', 'B'] });
  render(null, document.body);
  await open('bundles');
  $('[aria-label="Move A down"]')!.focus();
  await key('ArrowDown', { altKey: true });
  expect([focus(), mine()!.pinned]).toEqual(['Move A up', ['B', 'A']]);
});

it('of the buttons to choose one from Tab finds the chosen one, and the arrows choose', async () => {
  await press(ME);
  await open('bundles');
  const stops = () => $$('[role=radio]').filter((x) => x.tabIndex === 0).map((x) => x.textContent);
  expect(stops()).toEqual(['No mail left', 'A bundle each']);
  $('[role=radio]')!.focus();
  await key('ArrowRight');
  expect([focus(), mine(), stops()]).toEqual(['No unread left', { countMode: 'unread' }, ['No unread left', 'A bundle each']]);
  await key('ArrowDown');
  expect([focus(), mine()]).toEqual(['No mail left', { countMode: 'all' }]);
  await key('ArrowLeft', { altKey: true });
  expect(focus()).toBe('No mail left');
});

const writes = (k: string) => kept.writes.filter((x) => x === k).length;
/** What a control's value is made of, and what is said of it. */
const give = (el: HTMLInputElement | HTMLSelectElement, value: string, ...said: string[]) => {
  el.value = value;
  for (const type of said) el.dispatchEvent(new Event(type, { bubbles: true }));
};

it('the width is kept once for an arrow key held on it, however many steps it goes', async () => {
  await press(ME);
  await open();
  const w = $<HTMLInputElement>('.range')!;
  w.focus();
  for (let px = 268; px <= 440; px += 4) {
    w.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    give(w, String(px), 'input', 'change');
  }
  await rest();
  expect([said('.val'), writes('sync:prefs')]).toEqual([['440 px'], 0]);
  w.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  await rest();
  expect([kept.values.get('sync:prefs'), writes('sync:prefs')]).toEqual([{ width: 440 }, 1]);
  // Gone from with the key down, and with the mouse.
  w.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  give(w, '436', 'input', 'change', 'blur');
  await rest();
  expect(kept.values.get('sync:prefs')).toEqual({ width: 436 });
  give(w, '300', 'input', 'change');
  await rest();
  expect([kept.values.get('sync:prefs'), writes('sync:prefs')]).toEqual([{ width: 300 }, 3]);
});

it("what is being typed on Home stays when a setting is changed elsewhere, and is kept on leaving it", async () => {
  const home = [{ id: 'a', name: 'To do', query: 'is:starred' }];
  kept.values.set(settingsOf(ME), { home });
  await press(ME);
  await open('home');
  const [name, q] = $$<HTMLInputElement>('.items.home input') as [HTMLInputElement, HTMLInputElement];
  name.focus();
  give(name, 'To d', 'input');
  await kept.storage.setItem(settingsOf(ME), { home: [{ ...home[0], query: 'label:x' }], pinned: ['Work'] });
  await rest();
  expect([name.value, q.value]).toEqual(['To d', 'label:x']);
  give(name, 'To day', 'input', 'change', 'blur');
  await rest();
  expect([name.value, mine()]).toEqual(['To day', { home: [{ id: 'a', name: 'To day', query: 'label:x' }], pinned: ['Work'] }]);
});

const change = (at: number, subject: string, label: string) => ({ at: new Date(at).toISOString(), thread: subject, link: '', subject, from: 'Ann', before: [], after: [label], added: [label], removed: [] });
const rows = () => said('tbody td:nth-child(3)');

it('"Today" in the log is since midnight, and the 7 days are times 24 hours', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 4, 20, 9) });
  const [day, hour] = [86_400_000, 3_600_000];
  const midnight = new Date(2026, 4, 20).getTime();
  await kept.storage.setItem(`local:labellog:${ME}`, [change(midnight, 'early', 'A'), change(midnight - hour, 'last night', 'A'), change(Date.now() - 7 * day + hour, 'a week', 'A'), change(Date.now() - 7 * day - hour, 'more', 'A')]);
  await press(ME);
  await open('log');
  const time = $<HTMLSelectElement>('[aria-label="Time"]')!;
  give(time, '1', 'change');
  await rest();
  expect(rows()).toEqual(['early']);
  give(time, '7', 'change');
  await rest();
  expect(rows()).toEqual(['early', 'last night', 'a week']);
});

it('the log is no longer filtered by a label that is gone from it', async () => {
  const log = (label: string) => kept.storage.setItem(`local:labellog:${ME}`, [change(1, label, label), change(1, 'Other', 'Other')]);
  await log('Work');
  await press(ME);
  await open('log');
  const label = $<HTMLSelectElement>('[aria-label="Label"]')!;
  give(label, 'Work', 'change');
  await rest();
  expect(rows()).toEqual(['Work']);
  await log('News');
  await rest();
  expect([label.value, rows()]).toEqual(['', ['News', 'Other']]);
});

it('the file of an export has the name of the extension and the day', async () => {
  await press(ME);
  await open('data');
  const names: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  $$('.btn').find((x) => x.textContent === 'Export')!.click();
  click.mockRestore();
  expect(names).toEqual([`tidings-settings-${new Date().toISOString().slice(0, 10)}.json`]);
});

it('says why there is no label to pin or hide where none is known, and nothing where all are taken', async () => {
  await press(ME);
  await open('bundles');
  const why = () => said('section > .note').filter((x) => x.startsWith('No labels'));
  expect(why()).toEqual(['pin', 'hide'].map((x) => `No labels to ${x} yet. They show up here once Tidings has seen them in Gmail.`));
  await kept.storage.setItem(noteOf(ME), { at: 1, rows: [row('1', ['Work'])] });
  await rest();
  expect([why(), offered('Pin')]).toEqual([[], ['Work']]);
  await choose('Pin', 'Work');
  expect([why(), $$('select').length]).toEqual([[], 0]);
});
