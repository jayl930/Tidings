// @vitest-environment happy-dom
/** Which tab of Gmail does what the options page asks for the labels, and what it says of it (runner.ts). What is done in Gmail is made up here: labelsDom.test.ts. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LabelAnswer, LabelReq } from './protocol';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));

const ME = 'me@example.com';
let did: string[] = [];
const ends: (() => void)[] = [];

/** A tab of Gmail with these labels. */
async function tab(name: string, has: string[]) {
  vi.resetModules();
  class Refused extends Error {}
  class Behind extends Refused {}
  vi.doMock('./labelsDom', () => ({
    LABELS: 'settings/labels',
    Refused,
    Behind,
    openLabels: async () => {},
    closeAll: async () => {},
    labels: () => has.map((path) => ({ path, color: null, listed: true })),
    save: async (from: string | null, path: string) => {
      if (from !== null && !has.includes(from)) throw new Behind('not here');
      has.splice(from === null ? has.length : has.indexOf(from), 1, path);
    },
  }));
  const { installLabelRunner } = await import('./runner');
  const end = installLabelRunner(ME, { out: async () => (did.push(name), () => {}) });
  ends.push(end);
  return end;
}
const put = (what: object) => kept.storage.setItem(`local:labelReq:${ME}`, { ...what, at: Date.now() } as LabelReq);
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
  did = [];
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
  expect(said(await ask({ kind: 'save', from: 'New', path: 'Newer' }))).toEqual([null, 'not here']);
  expect(said(await ask({ kind: 'list' }))).toEqual([['Old'], null]);
  expect(did).toEqual(['one', 'two', 'two']);
});
