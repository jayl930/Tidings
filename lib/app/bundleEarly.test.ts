/**
 * A bundle clicked in the first seconds of a tab, whatever Gmail does with the
 * search for it: its rows come, and soon. Live (2026-12-27, round 24, C1) they
 * were there after 0.9, 1.0, 1.8 and 4.2s, and once not at all in the 11s it was
 * looked at. How soon they are there when all goes well is in bundleFirst.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME, NO_LABEL, type Facts, type ThreadId, type ViewKey } from '../core/types';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { SAYS } from '../engine/noRows';
import { SECOND_MS, switchWorld, type SwitchOptions, type SwitchWorld } from '../fakepage/switchWorld';
import type { TestPage } from '../fakepage/testPage';
import { ACCOUNT } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';

vi.setConfig({ testTimeout: 60_000 });

const t = (n: number): ThreadId => 'thread-f:' + n;
/** When Gmail has its list there, ms. */
const LIST = 1_300;
/** The longest such a search takes, and a moment for the way there and to draw. */
const FOUND = 780 + 150;
/** "Far" is on the second page of ten alone, "Mixed" on all of them. */
const labelsAt = (i: number): string[] => ([12, 14].includes(i) ? ['Far'] : [3, 13, 23].includes(i) ? ['Mixed'] : i % 3 ? ['Work'] : []);
const inbox = (n: number, labels = labelsAt): Facts[] => Array.from({ length: n }, (_, i) => mail(t(1000 - i), labels(i), { unread: i % 2 === 0, starred: i % 5 === 0 }));
const FAR: ViewKey = 'label:Far';

let w: SwitchWorld;
afterEach(() => w.dispose());

interface Tab extends SwitchOptions {
  mails?: Facts[];
  /** What Gmail does otherwise in this tab, which begins at `start`. `after`: so long after that. */
  gmail?: (g: TestPage, start: number, after: (ms: number, fn: () => void) => void) => void;
}

/** A tab of a browser that had one before, `at` ms after its start. */
function tab(at: number, { mails = inbox(26), gmail, ...o }: Tab = {}): void {
  const before = switchWorld(mails, { page: 10, ...o });
  before.sched.advance(mails.length > 100 ? 90_000 : 15_000);
  // (Where Gmail stands on another list, it is on its way back for a moment.)
  before.tab.stop();
  before.sched.advance(2_000);
  before.dispose();
  const start = before.sched.now;
  w = switchWorld(mails, { page: 10, firstList: LIST, ...o, beside: before, first: (g) => gmail?.(g, start, (ms, fn) => void before.sched.after(ms, fn)) });
  w.sched.after(SECOND_MS + 200, () => w.gmail.signIn(ACCOUNT));
  w.sched.advance(at);
}
const click = (key: ViewKey): void => w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelector<HTMLElement>(`[data-key="${key}"]`)!.click();
const rows = (): ThreadId[] => [...w.gmail.doc.querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW)!);
/** How long it takes until these rows and no others are there, ms. Until then our list never says that there is no mail. */
function until(ids: readonly ThreadId[], most = 40_000): number {
  for (let ms = 0; ms < most; ms += 10) {
    w.sched.advance(10);
    if (rows().join() === ids.join()) return ms + 10;
    expect(w.gmail.doc.getElementById(HOST_ID)?.textContent ?? '').not.toContain(SAYS);
  }
  return Infinity;
}
const having = (label: string, mails = inbox(26)): ThreadId[] => mails.filter((f) => f.labels.includes(label)).map((f) => f.id);
function press(key: string): void {
  const win = w.gmail.doc.defaultView!;
  for (const type of ['keydown', 'keyup']) w.gmail.doc.body.dispatchEvent(new win.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
}

/** What Gmail may do, and how much later the rows may be there than when all goes well, ms. */
const WAYS: [name: string, late: number, gmail: Tab['gmail']][] = [
  ['Gmail goes to no address for a moment after its list is there', 1_300, (g, start) => void (g.deafUntil = start + LIST + 400)],
  ['nor for 3 s after that', 3_700, (g, start) => void (g.deafUntil = start + LIST + 3_000)],
  ['it has no count over what it found', 400, (g) => void (g.countMs = [60_000, 60_000])],
  ['its first search takes 8 s', 8_000, (g) => void (g.searchAfter = (n) => (n === 1 ? 8_300 : undefined))],
  ['every search takes it 8 s', 8_000, (g) => void (g.searchAfter = () => 8_300)],
  ['it puts the address of its inbox back once it has loaded all of that', 1_000, (g, _, after) => after(LIST + 500, () => g.address.startsWith('search') && g.tab.go('inbox', false, false))],
];

describe('a bundle clicked in the first seconds of a tab', () => {
  // (The clicks of each way fall between those of the others: each 300 ms, and 50 ms further on in the next.)
  it.each(WAYS.map((way, i) => [...way, i * 50] as const))('has its rows, and soon, also where %s', (_, late, gmail, off) => {
    for (let at = 700 + off; at < 3_000; at += 300) {
      tab(at, { gmail });
      click(FAR);
      expect(until(having('Far')), `clicked after ${at} ms`).toBeLessThan(Math.max(0, LIST - at) + FOUND + late);
      w.dispose();
    }
  });

  it('has them with the inbox where no search ever comes, and the search is not made again and again', () => {
    let searches = 0;
    tab(1_500, { gmail: (g) => void (g.searchAfter = (n) => ((searches = n), Infinity)) });
    click(FAR);
    expect(until(having('Far'))).toBeLessThan(8_000 + 8_000 + 4_000);
    // (Said twice, in different words, and once more: lib/engine/unheard.ts.)
    expect(searches).toBe(3);
  });

  // (Gmail takes longer over a search for mail with no label: 1.2 s, live round 24, H1.)
  it.each([
    ['in an inbox of one page', 9, FAR, FOUND, (i: number) => (i === 4 || i === 6 ? ['Far'] : ['Work'])],
    ['in one of twenty', 196, FAR, FOUND, (i: number) => (i === 143 || i === 150 ? ['Far'] : ['Work'])],
    ['where it is "No label"', 26, NO_LABEL, 2_300 + 150, (i: number) => (i === 15 || i === 17 ? [] : ['Work'])],
  ])('has them at once %s, and Home has its own after it', (_, n, key, found, labels) => {
    const mails = inbox(n, labels);
    const ids = mails.filter((f) => (key === FAR ? f.labels.includes('Far') : !f.labels.length)).map((f) => f.id);
    for (const at of [900, 1_500, 2_600]) {
      tab(at, { mails });
      click(key);
      expect(until(ids), `clicked after ${at} ms`).toBeLessThan(Math.max(0, LIST - at) + found);
      click(HOME);
      w.sched.advance(3_000);
      const starred = new Set(mails.filter((f) => f.starred).map((f) => f.id));
      expect([rows().length > 0, rows().filter((id) => !starred.has(id))], `Home after ${at} ms`).toEqual([true, []]);
      w.dispose();
    }
  });

  it('a key pressed before the rows are there is kept for them: j and Enter open the second one, and nothing else is opened or changed', () => {
    for (const [at, pause] of [[900, 40], [1_400, 40], [1_400, 300], [2_600, 500]] as const) {
      tab(at);
      click(FAR);
      w.sched.advance(pause);
      press('j');
      press('Enter');
      w.sched.advance(4_000);
      expect([w.app.core.view.key, w.app.core.view.open, w.app.engine.showing()], `clicked after ${at} ms, ${pause} ms before the keys`).toEqual([FAR, having('Far')[1], having('Far')[1]]);
      expect(w.app.core.commands.failures).toEqual([]);
      w.dispose();
    }
  });

  it('one that changes mail does nothing before that, nor does what is pressed after it', () => {
    tab(1_400);
    click(FAR);
    press('e');
    press('Enter');
    w.sched.advance(4_000);
    expect([rows(), w.app.core.view.open]).toEqual([having('Far'), null]);
    expect(having('Far').every((id) => w.gmail.box.get(id)!.inbox)).toBe(true);
  });

  it('gone on to another bundle, they are not done there', () => {
    tab(1_400);
    click(FAR);
    press('Enter');
    click('label:Mixed');
    w.sched.advance(4_000);
    expect([rows(), w.app.core.view.open]).toEqual([having('Mixed'), null]);
  });
});
