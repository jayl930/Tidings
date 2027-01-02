// @vitest-environment happy-dom
/** What the tab of Gmail does of what the options page asks for the filters, and when (runner.ts). What is done in Gmail is made up here. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Locks } from '../fakepage/locks';
import { filterId, type SortJob, type SortReq } from './protocol';
import { installSortRunner, type SortRunner, type Way } from './runner';

const kept = await vi.hoisted(async () => (await import('../fakepage/extensionStorage')).extensionStorage());
vi.mock('wxt/utils/storage', () => ({ storage: kept.storage }));

const ME = 'me@example.com';
const FILTERS = [['a', 'Apply label "A"', false], ['b', 'Skip Inbox', false], ['c', 'Apply label "C"', false], ['d', 'Apply label "D", Delete it', true]] as const;
const id = (n: number): string => filterId(n, FILTERS[n]![0], FILTERS[n]![1]);
/** What was applied, in order; each takes a second. The ones in `bad` fail. */
const did = await vi.hoisted(async () => ({ all: [] as string[], bad: new Set<string>() }));
vi.mock('./filtersDom', () => ({
  FILTERS: 'settings/filters',
  openFilters: async () => {},
  closeDialogs: async () => {},
  rows: () => FILTERS.map(([match, action, deletes]) => ({ el: match, match, action, deletes })),
  applyToExisting: async (el: string) => {
    await new Promise((r) => setTimeout(r, 1000));
    if (did.bad.has(el)) throw new Error('Gmail did not answer.');
    did.all.push(el);
    return 'Also apply filter to 3 matching conversations.';
  },
}));

let trips: string[] = [];
let runner: SortRunner | null = null;
const tab = (out: Way['out'] = async () => (trips.push('out'), () => void trips.push('back'))) => (runner = installSortRunner(ME, { out }));
const ask = (what: { kind: 'list' | 'stop' } | { kind: 'run'; ids: string[] }, ms = 60_000) => kept.storage.setItem(`local:sortReq:${ME}`, { ...what, at: Date.now(), until: Date.now() + ms } satisfies SortReq);
const job = () => kept.values.get(`local:sortJob:${ME}`) as SortJob | undefined;
const rest = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  kept.clear();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: new Locks().of({}) });
  [did.all, trips] = [[], []];
  did.bad.clear();
});
afterEach(() => {
  runner?.stop();
  vi.useRealTimers();
});

it('reads the filters for who asked before the tab was there, and not for who does not wait any more', async () => {
  await ask({ kind: 'run', ids: [id(0)] }, 1000);
  await rest(2000);
  tab().stop();
  await rest(5000);
  expect([trips, job()]).toEqual([[], undefined]);
  await ask({ kind: 'list' });
  tab();
  await rest();
  expect([trips, kept.values.get(`local:filters:${ME}`)]).toEqual([['out', 'back'], { at: expect.any(Number), filters: expect.objectContaining({ length: 4 }) }]);
});

it('does one thing after the other, each once', async () => {
  tab();
  await ask({ kind: 'run', ids: [id(1), id(0)] });
  await rest(500);
  await ask({ kind: 'list' });
  await rest(1000);
  expect([did.all, job()!.state, kept.values.has(`local:filters:${ME}`)]).toEqual([['b'], 'running', false]);
  await rest(5000);
  expect([did.all, job()!.state, kept.values.has(`local:filters:${ME}`), trips]).toEqual([['b', 'a'], 'done', true, ['out', 'back', 'out', 'back']]);
});

it('ends a run after the filter it is at, and the next one runs', async () => {
  tab();
  await ask({ kind: 'run', ids: [id(0), id(1), id(2)] });
  await rest(500);
  await ask({ kind: 'stop' });
  await rest(5000);
  expect([did.all, job()!.state, job()!.items.map((i) => i.status)]).toEqual([['a'], 'stopped', ['done', 'waiting', 'waiting']]);
  await ask({ kind: 'run', ids: [id(2)] });
  await rest(5000);
  expect([did.all, job()!.state]).toEqual([['a', 'c'], 'done']);
});

it('applies the label rules on one trip, those that delete left out, and says whether all of them were', async () => {
  const { applyLabelRules } = tab();
  let came: boolean | undefined;
  void applyLabelRules().then((all) => (came = all));
  await rest(5000);
  expect([came, did.all, trips]).toEqual([true, ['a', 'c'], ['out', 'back']]);
  did.bad.add('a');
  void applyLabelRules().then((all) => (came = all));
  await rest(5000);
  expect([came, did.all.slice(2), kept.values.has(`local:filters:${ME}`)]).toEqual([false, ['c'], false]);
});

it('gives the turn to the next one also where the tab is through before Gmail was', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  await ask({ kind: 'list' });
  tab(() => Promise.reject(new Error('this tab is through'))).stop();
  await rest();
  tab();
  await ask({ kind: 'list' });
  await rest();
  expect([trips, error.mock.calls.length]).toEqual([['out', 'back'], 1]);
});
