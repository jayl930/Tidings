/**
 * Our screen cannot be made of Gmail's page: it fails as it starts, or it
 * never has anything to show. The tab is plain Gmail then, whole: nothing of
 * ours stands on the page, no key is taken, and nothing is asked of Gmail.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { FIRST, HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { GmailPort } from '../engine/gmailPort';
import { SECOND_MS, switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import type { TestPage } from '../fakepage/testPage';
import { List } from '../screen/list';
import { Stage } from '../screen/stage';
import { mail } from '../sim/world';
import { ONOFF_ID } from '../widgets/onOff';
import { GIVE_UP_MS, ON_KEY } from './onOff';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), []));
const doc = (w: SwitchWorld): Document => w.gmail.doc;
const root = (w: SwitchWorld): HTMLElement => doc(w).documentElement;

/** Whatever of ours is on the page, but for the button in Gmail's bar. */
const traces = (w: SwitchWorld): string[] => [
  ...[...doc(w).querySelectorAll('[id^="tidings-"]')].filter((el) => el.id !== ONOFF_ID).map((el) => '#' + el.id),
  ...[...root(w).attributes].map((a) => a.name).filter((n) => n.startsWith('data-tidings')),
];
/** The keys Gmail hears. */
function heard(w: SwitchWorld, keys: string[]): string[] {
  const win = doc(w).defaultView as unknown as typeof globalThis;
  const got: string[] = [];
  const gmail = (e: Event): void => void got.push((e as KeyboardEvent).key);
  doc(w).body.addEventListener('keydown', gmail);
  for (const key of keys) doc(w).body.dispatchEvent(new win.KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
  doc(w).body.removeEventListener('keydown', gmail);
  return got;
}
const KEYS = ['j', 'e', 'Enter', 'x', '\\', 'l', 'ArrowLeft'];
/** The tab stood like this the last time: the first script draws all of it in grey, and gives Gmail's column no room. */
function before(): Record<string, string> {
  const w = switchWorld(box(3));
  w.sched.advance(10_000);
  const site = Object.fromEntries(w.site);
  w.dispose();
  return site;
}

let said: MockInstance;
beforeEach(() => void (said = vi.spyOn(console, 'error').mockImplementation(() => {})));
afterEach(() => void vi.restoreAllMocks());

describe('a screen that fails as it starts', () => {
  const FAILS: [string, () => MockInstance][] = [
    ["as Gmail's page is read for the first time", () => vi.spyOn(GmailPort.prototype, 'start').mockImplementation(() => { throw new Error('odd') })],
    ['as it is laid out', () => vi.spyOn(Stage.prototype, 'update').mockImplementation(() => { throw new Error('odd') })],
    ['as our list is drawn', () => vi.spyOn(List.prototype, 'render').mockImplementation(() => { throw new Error('odd') })],
  ];
  for (const [when, breaks] of FAILS) {
    it(`${when}: the tab is plain Gmail at once, and says why to whoever looks`, () => {
      const site = before();
      const odd = breaks();
      const w = switchWorld(box(3), { site });
      // (What the first script put there.)
      expect([root(w).getAttribute(STAGE), root(w).getAttribute(FIRST), !!doc(w).getElementById(HOST_ID), !!doc(w).getElementById(PANEL_ID)]).toEqual(['boot', 'list', true, true]);
      w.sched.advance(SECOND_MS);
      expect(traces(w)).toEqual([]);
      expect(w.tab.app).toBe(null);
      expect(said).toHaveBeenCalledTimes(1);
      w.sched.advance(60_000);
      expect(traces(w)).toEqual([]);
      expect(heard(w, KEYS)).toEqual(KEYS);
      expect([w.gmail.onShow, w.gmail.address, w.gmail.did]).toEqual(['home', 'inbox', []]);
      expect(said).toHaveBeenCalledTimes(1);

      // ---- and another try is another try ----
      odd.mockRestore();
      w.kept.set(ON_KEY, false);
      w.sched.advance(1000);
      w.kept.set(ON_KEY, true);
      w.sched.advance(5000);
      expect(root(w).getAttribute(STAGE)).toBe('list');
      expect(w.tab.app).not.toBe(null);
      w.dispose();
    });
  }
});

describe("a screen that fails from the first look at Gmail's list on", () => {
  it('and so stays in grey for ever: all of it goes, and Gmail is in sight', () => {
    const site = before();
    const w = switchWorld(box(3), { site });
    w.sched.advance(SECOND_MS);
    expect(root(w).getAttribute(STAGE)).toBe('boot');
    // (Every look at it comes to nothing, as where each of them fails over something that Gmail does not have any more.)
    vi.spyOn(Stage.prototype, 'update').mockImplementation(() => 'boot');
    w.sched.advance(GIVE_UP_MS - SECOND_MS);
    expect(root(w).getAttribute(STAGE)).toBe('boot');
    w.sched.advance(SECOND_MS + 10);
    expect(traces(w)).toEqual([]);
    expect(w.tab.app).toBe(null);
    expect(heard(w, KEYS)).toEqual(KEYS);
    w.dispose();
  });
});

describe("rows that Gmail draws in another way than it did", () => {
  /** Every row of Gmail's is one this code does not know. */
  const other = (gmail: TestPage): void => {
    const page = gmail as unknown as { paint(tr: HTMLElement, ...more: unknown[]): void };
    const paint = page.paint.bind(gmail);
    page.paint = (tr, ...more) => {
      paint(tr, ...more);
      tr.classList.replace('zA', 'zQ');
    };
  };

  it("are not an empty inbox: Gmail's own list is on show, with nothing of ours beside it, and stays so", () => {
    const w = switchWorld(box(3), { first: other });
    w.sched.advance(10_000);
    const stands = () => [root(w).getAttribute(STAGE), root(w).getAttribute(PANEL)];
    expect(stands()).toEqual(['native', null]);
    expect(doc(w).querySelectorAll('div[role="main"] tr.zQ').length).toBe(3);
    expect(heard(w, KEYS)).toEqual(KEYS);
    // Mail comes in, and Gmail's list is read again by itself, more than once.
    w.gmail.arrive(mail(t(9), []));
    for (let i = 0; i < 30; i++) {
      w.sched.advance(10_000);
      if (i % 5 === 0) w.wake();
      expect(stands()).toEqual(['native', null]);
    }
    expect(w.gmail.did).toEqual([]);
    w.dispose();
  });

  it('are not taken for an inbox that was emptied either, where they come with a Refresh later on', () => {
    const w = switchWorld(box(3));
    w.sched.advance(10_000);
    const stands = () => [root(w).getAttribute(STAGE), root(w).getAttribute(PANEL)];
    expect(stands()).toEqual(['list', 'wide']);
    other(w.gmail);
    for (const tr of doc(w).querySelectorAll('div[role="main"] tr.zA')) tr.classList.replace('zA', 'zQ');
    w.sched.advance(400_000);
    w.wake();
    w.sched.advance(5_000);
    for (let i = 0; i < 100; i++) {
      expect(stands()).toEqual(['native', null]);
      w.sched.advance(100);
    }
    w.dispose();
  });

  it('while an inbox with nothing in it is just that: the panel stands beside what Gmail says there', () => {
    const w = switchWorld([], { first: other });
    w.sched.advance(10_000);
    expect([root(w).getAttribute(STAGE), root(w).getAttribute(PANEL)]).toEqual(['native', 'wide']);
    w.dispose();
  });
});
