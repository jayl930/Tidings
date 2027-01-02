// @vitest-environment happy-dom
/** Gmail's Filters settings, driven on the stand-in's (lib/fakepage/settings.ts), and what is waited for there (until.ts): the page, and not the clock. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Settings } from '../fakepage/settings';
import { applyToExisting, FILTERS, openFilters, rows } from './filtersDom';
import { DRAW_MS, WAIT_MS } from './protocol';
import { until } from './until';

let gmail: Settings;
/** What Gmail has yet to do. */
let due: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  // (There is no layout here: what is in the page is to be seen.)
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get(this: HTMLElement) { return this.isConnected ? document.body : null; } });
  document.body.innerHTML = '';
  location.hash = FILTERS;
  due = [];
  gmail = new Settings({ doc: document, after: (_ms, fn) => void due.push(fn), keys: () => true, save: () => {}, touch: () => {}, relabel: () => {} });
  gmail.filters.push({ match: 'from:a', does: 'Apply label "A"', mails: 12 }, { match: 'from:b', does: 'Apply label "B"', mails: 1 });
});
afterEach(() => vi.useRealTimers());

const draw = (): void => document.body.append(gmail.view(FILTERS));
/** Everything happens that needs no clock. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const gmailDoes = async (): Promise<void> => {
  for (const fn of due.splice(0)) fn();
  await settle();
};
/** What came of it so far. */
function result<T>(work: Promise<T>): { came?: T; error?: string } {
  const out: { came?: T; error?: string } = {};
  work.then((v) => (out.came = v), (e: Error) => (out.error = e.message));
  return out;
}

it('a filter is applied in the very steps in which Gmail goes on, and the clock stands still', async () => {
  draw();
  const was = Date.now();
  const of = result(applyToExisting(rows()[0]!.el));
  await settle();
  expect(due.length).toBe(1);
  await gmailDoes();
  expect(gmail.saved).toEqual([[0, true]]);
  expect(of).toEqual({});
  await gmailDoes();
  expect([of.came, Date.now() - was]).toEqual(['Also apply filter to 12 matching conversations.', 0]);
});

it('OK is said once to a question of Gmail, and never to one about deleting', async () => {
  draw();
  const of = result(applyToExisting(rows()[0]!.el));
  await settle();
  // (Its own box is none of these questions.)
  document.querySelector('[role="dialog"]')!.removeAttribute('role');
  await gmailDoes();
  const said: string[] = [];
  const asks = (text: string): HTMLElement => {
    const box = document.createElement('div');
    box.setAttribute('role', 'alertdialog');
    box.innerHTML = `<p>${text}</p><button>OK</button>`;
    // (Gmail's page changes with the press.)
    box.querySelector('button')!.addEventListener('click', () => (said.push(text), box.setAttribute('data-n', String(Math.min(said.length, 3))), said.length > 3 && box.remove()));
    document.body.append(box);
    return box;
  };
  const first = asks('This is a lot of mail.');
  await settle();
  document.body.append(document.createElement('i'));
  await settle();
  expect(said).toEqual(['This is a lot of mail.']);
  first.remove();
  asks('Really delete this filter?');
  await gmailDoes();
  expect([said.length, !!of.came]).toEqual([1, true]);
});

it('the filters are read once their number stands still, and not while Gmail is drawing them', async () => {
  const of = result(openFilters().then(() => rows().length));
  await vi.advanceTimersByTimeAsync(2_000);
  draw();
  await vi.advanceTimersByTimeAsync(DRAW_MS - 50);
  gmail.filters.push({ match: 'from:c', does: 'Apply label "C"', mails: 1 });
  document.body.innerHTML = '';
  draw();
  await vi.advanceTimersByTimeAsync(DRAW_MS - 50);
  expect(of).toEqual({});
  await vi.advanceTimersByTimeAsync(50);
  expect(of).toEqual({ came: 3 });
});

it('what never comes is given up in the end', async () => {
  const of = result(until(() => false));
  await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
  expect(of).toEqual({});
  await vi.advanceTimersByTimeAsync(1);
  expect(of.error).toMatch(/did not answer/);
  // (What nothing told of is seen then.)
  let there = false;
  const late = result(until(() => there, 1_000));
  there = true;
  await vi.advanceTimersByTimeAsync(1_000);
  expect(late).toEqual({ came: true });
});
