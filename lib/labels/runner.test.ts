// @vitest-environment happy-dom
/** Which tab of Gmail does what the options page asks for the labels, and what it says of it (runner.ts). What is done in Gmail is made up here: labelsDom.test.ts. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Locks } from '../fakepage/locks';
import { filterId } from '../sort/protocol';
import type { Renamed } from './runner';
import type { LabelAnswer, LabelReq } from './protocol';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));

const ME = 'me@example.com';
let did: string[] = [];
let went: [string, string | null][] = [];
const ends: (() => void)[] = [];

/** A tab of Gmail with these labels. `slow`: it takes so long to open their settings. `blind`: once one was changed they are not on show any more. */
async function tab(name: string, has: string[], { slow = 0, blind = false, along = (async (names) => void went.push(...names)) as Renamed } = {}) {
  vi.resetModules();
  class Refused extends Error {}
  class Behind extends Refused {}
  vi.doMock('./labelsDom', () => ({
    LABELS: 'settings/labels',
    Refused,
    Behind,
    openLabels: () => (slow ? new Promise((r) => setTimeout(r, slow)) : Promise.resolve()),
    closeAll: async () => {},
    labels: () => (blind && went.length ? null : has.map((path) => ({ path, color: null, listed: true }))),
    save: async (from: string | null, path: string) => {
      if (from !== null && !has.includes(from)) throw new Behind('not here');
      has.splice(from === null ? has.length : has.indexOf(from), 1, path);
      return !blind;
    },
    paint: async () => {
      throw new Refused('The color was not set.');
    },
    remove: async (all: string[]) => (has.splice(has.indexOf(all[0]!), all.length), true),
  }));
  vi.doMock('../sort/filtersDom', () => ({
    FILTERS: 'settings/filters',
    openFilters: async () => {},
    rows: () => [{ el: null, match: 'a', action: 'b', deletes: false }],
    applyToExisting: () => new Promise((r) => setTimeout(() => r('1'), 10_000)),
  }));
  const way = { out: async () => (did.push(name), () => {}) };
  const end = (await import('./runner')).installLabelRunner(ME, way, along);
  ends.push(end, (await import('../sort/runner')).installSortRunner(ME, way).stop);
  return end;
}
const put = (what: object, until = Date.now() + 60_000) => kept.storage.setItem(`local:labelReq:${ME}`, { ...what, at: Date.now(), until } as LabelReq);
const ask = async (what: object): Promise<LabelAnswer | null> => {
  const at = Date.now();
  await put(what);
  await vi.advanceTimersByTimeAsync(5000);
  const came = kept.values.get(`local:labels:${ME}`) as LabelAnswer | undefined;
  return came?.to === at ? came : null;
};
const said = (a: LabelAnswer | null) => a && [a.labels?.map((l) => l.path) ?? null, a.error ?? null];

beforeEach(() => {
  vi.useFakeTimers();
  kept.clear();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: new Locks().of({}) });
  did = [];
  went = [];
});
afterEach(() => {
  ends.splice(0).forEach((end) => end());
  vi.useRealTimers();
});

it('has the tab that did the last step do the next one, for another may not know of it yet, and each once', async () => {
  await tab('one', ['Old']);
  expect(said(await ask({ kind: 'save', from: 'Old', path: 'New' }))).toEqual([['New'], null]);
  await tab('two', ['Old']);
  for (let i = 0; i < 8; i++) expect(said(await ask({ kind: 'save', from: 'New', path: 'New' }))).toEqual([['New'], null]);
  expect(did).toEqual(Array(9).fill('one'));
});

it('has that tab do also what is asked just when the other one looks whether the last was done', async () => {
  await tab('one', ['Old']);
  await ask({ kind: 'save', from: 'Old', path: 'New' });
  await tab('two', ['Old']);
  for (const gap of [1950, 2050, 2100, 2150, 2250]) {
    await put({ kind: 'list' });
    await vi.advanceTimersByTimeAsync(gap);
    expect(said(await ask({ kind: 'save', from: 'New', path: 'New' })), `${gap} ms after the last`).toEqual([['New'], null]);
  }
  expect(did).toEqual(Array(11).fill('one'));
});

it('has another tab do it where that one is gone; what it does not know is no word on the labels', async () => {
  const gone = await tab('one', ['Old']);
  await ask({ kind: 'save', from: 'Old', path: 'New' });
  await tab('two', ['Old']);
  gone();
  // (At once: the clock stands still.)
  await put({ kind: 'save', from: 'New', path: 'Newer' });
  await vi.advanceTimersByTimeAsync(0);
  expect(said(kept.values.get(`local:labels:${ME}`) as LabelAnswer)).toEqual([null, 'not here']);
  expect(said(await ask({ kind: 'list' }))).toEqual([['Old'], null]);
  expect(did).toEqual(['one', 'two', 'two']);
});

it('does also what was asked for before the tab was there, and nothing that nobody waits for any more', async () => {
  await put({ kind: 'list' });
  const first = Date.now();
  await vi.advanceTimersByTimeAsync(5000);
  const end = await tab('one', ['Old']);
  await vi.advanceTimersByTimeAsync(0);
  expect(kept.values.get(`local:labels:${ME}`)).toMatchObject({ to: first, labels: [{ path: 'Old' }] });
  end();
  await put({ kind: 'save', from: 'Old', path: 'New' }, Date.now() + 1000);
  await vi.advanceTimersByTimeAsync(5000);
  await tab('two', ['Old']);
  await vi.advanceTimersByTimeAsync(5000);
  expect(did).toEqual(['one']);
});

it('leaves what goes by the names of labels to follow, before it says that it is done, whatever came of the color', async () => {
  const has = ['Old', 'Old/Acme', 'Older'];
  let over = () => {};
  await tab('one', has, { along: (names) => (went.push(...names), new Promise((done) => (over = done))) });
  await put({ kind: 'save', from: 'Old', path: 'New', color: '#1e53b8' });
  await vi.advanceTimersByTimeAsync(5000);
  expect([went, kept.values.has(`local:labels:${ME}`)]).toEqual([[['Old', 'New'], ['Old/Acme', 'New/Acme']], false]);
  over();
  await vi.advanceTimersByTimeAsync(0);
  expect(kept.values.get(`local:labels:${ME}`)).toMatchObject({ saved: true, error: 'The color was not set.' });
  went = [];
  await put({ kind: 'remove', all: ['New', 'Old/Acme'] });
  await vi.advanceTimersByTimeAsync(0);
  expect(went).toEqual([['New', null], ['Old/Acme', null]]);
});

it('says that it is done, and nothing of how they are now, where they are not on show any more', async () => {
  await tab('one', ['Old'], { blind: true });
  const came = await ask({ kind: 'save', from: 'Old', path: 'New' });
  expect([said(came), came!.saved]).toEqual([[null, null], true]);
});

it('does what is asked for while the tab is busy once it is through with that, of whichever of the two it is', async () => {
  await tab('one', ['Old'], { slow: 800 });
  await put({ kind: 'list' });
  await vi.advanceTimersByTimeAsync(500);
  await kept.storage.setItem(`local:sortReq:${ME}`, { kind: 'list', at: Date.now(), until: Date.now() + 60_000 });
  await put({ kind: 'save', from: 'Old', path: 'New' });
  await vi.advanceTimersByTimeAsync(2000);
  expect([kept.values.has(`local:filters:${ME}`), said(kept.values.get(`local:labels:${ME}`) as LabelAnswer)]).toEqual([true, [['New'], null]]);
});

it('says at once that mail is being sorted, and keeps what is known of the labels', async () => {
  await tab('one', ['Old']);
  await ask({ kind: 'list' });
  await kept.storage.setItem(`local:sortReq:${ME}`, { kind: 'run', ids: [filterId(0, 'a', 'b')], at: Date.now(), until: Date.now() + 60_000 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(said(await ask({ kind: 'save', from: 'Old', path: 'New' }))).toEqual([['Old'], 'Gmail is sorting your mail. Try again once that is done.']);
  await vi.advanceTimersByTimeAsync(10_000);
  expect([(kept.values.get(`local:sortJob:${ME}`) as { state: string }).state, went]).toEqual(['done', []]);
});
