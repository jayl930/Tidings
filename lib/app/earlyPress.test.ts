/**
 * The keys in the first seconds of a tab, with rows in sight and Gmail still on
 * its way to the bundle behind them: they work at once, all of them. Live
 * (2026-12-27, round 26, C3) every j was lost until Gmail had come there, 2.3
 * and 6.5s after the click. Why that can be is in lib/engine/keysStay.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME, INBOX, type Facts, type ThreadId, type ViewKey } from '../core/types';
import { HOST_ID, PANEL_ID, stageOf } from '../engine/column';
import { SECOND_MS, switchWorld, type SwitchWorld } from '../fakepage/switchWorld';
import { ACCOUNT } from '../fakepage/world';
import { PICKER_ID } from '../screen/picker';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';

vi.setConfig({ testTimeout: 60_000 });

const t = (n: number): ThreadId => 'thread-f:' + n;
/** When Gmail has its first list there, ms, and how long its further pages take, and the search for the bundle. */
const LIST = 1_300;
const PAGE = 3_000;
const SEARCH = [2_000, 6_500];
/** After the click, ms. */
const PACES = [100, 300, 500, 1_000, 2_000, 4_000];
const MAILS: Facts[] = Array.from({ length: 26 }, (_, i) => mail(t(100 - i), i % 3 ? ['Work'] : [], { unread: i % 2 === 0, starred: i % 5 === 0 }));
const WORK: ViewKey = 'label:Work';

let w: SwitchWorld;
afterEach(() => w.dispose());

const doc = (): Document => w.gmail.doc;
const rows = (): ThreadId[] => [...doc().querySelectorAll(`#${HOST_ID} [${ROW}]`)].map((r) => r.getAttribute(ROW)!);
const marked = (): ThreadId | null => doc().querySelector(`#${HOST_ID} [${ROW}].btb`)?.getAttribute(ROW) ?? null;
/** Where Gmail is told of what: which mail is another than it was, but for what reading it changes. */
const changed = (): ThreadId[] => MAILS.filter((f) => JSON.stringify({ ...w.gmail.box.get(f.id), unread: f.unread }) !== JSON.stringify(f)).map((f) => f.id);

function press(...keys: string[]): void {
  const win = doc().defaultView!;
  for (const key of keys) for (const type of ['keydown', 'keyup']) (doc().activeElement ?? doc().body).dispatchEvent(new win.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
}

/** A tab of a browser that had one before. The user is on `key` 0.4 s after Gmail's list is there, on Home once its own search is through, and `pace` ms go by. */
function on(key: ViewKey, pace: number, search = SEARCH[1]!, split = false): void {
  const before = switchWorld(MAILS, { page: 10, split });
  before.sched.advance(12_000);
  before.tab.stop();
  before.sched.advance(2_000);
  before.dispose();
  const first: Parameters<typeof switchWorld>[1] = { first: (g) => ((g.searchAfter = (n) => (n === 1 && key === HOME ? undefined : search)), (g.pageAfter = () => PAGE)) };
  w = switchWorld(MAILS, { page: 10, split, beside: before, firstList: LIST, ...first });
  w.sched.after(SECOND_MS + 200, () => w.gmail.signIn(ACCOUNT));
  w.sched.advance(LIST + (key === HOME ? 2_400 : 400));
  if (key === INBOX) w.app.core.show(INBOX, 'list');
  else if (key !== HOME) {
    const row = doc().getElementById(PANEL_ID)!.shadowRoot!.querySelector<HTMLElement>(`[data-key="${key}"]`)!;
    const Mouse = doc().defaultView!.MouseEvent;
    for (const type of ['mousedown', 'mouseup', 'click']) row.dispatchEvent(new Mouse(type, { bubbles: true, cancelable: true, composed: true }) as unknown as Event);
  }
  w.sched.advance(pace);
}

/** This one was archived, and no other: it leaves the list at once. (From Home it does not: all that is there has a star here, and keeps its place by that.) */
const gone = (were: ThreadId[], id: ThreadId): void => {
  const stays = w.app.core.view.key === HOME;
  expect([rows(), w.app.core.facts(id)!.inbox]).toEqual([stays ? were : were.filter((x) => x !== id), false]);
};

/** What each key does at once, with the cursor on the first of the rows `were`, and what is so much later. */
const DOES: [name: string, keys: string[], at: (were: ThreadId[]) => void, later: (were: ThreadId[]) => void][] = [
  ['j', ['j'], (were) => expect(marked()).toBe(were[1]), (were) => expect([marked(), changed()]).toEqual([were[1], []])],
  ['j j k', ['j', 'j', 'k'], (were) => expect(marked()).toBe(were[1]), (were) => expect([marked(), changed()]).toEqual([were[1], []])],
  ['j and Enter', ['j', 'Enter'], (were) => expect(w.app.core.view.open).toBe(were[1]), (were) => expect([w.gmail.opened, /^read/.test(stageOf(doc())!), changed()]).toEqual([were[1], true, []])],
  ['j and e', ['j', 'e'], (were) => gone(were, were[1]!), (were) => expect([changed(), w.gmail.box.get(were[1]!)!.inbox]).toEqual([[were[1]], false])],
  ['e and z', ['e', 'z'], (were) => expect([rows()[0], marked()]).toEqual([were[0], were[0]]), (were) => expect([marked(), changed()]).toEqual([were[0], []])],
  ['j, x and e', ['j', 'x', 'k', 'e'], (were) => gone(were, were[1]!), (were) => expect(changed()).toEqual([were[1]])],
  ['x', ['x'], (were) => expect(w.app.core.view.picked).toEqual([were[0]]), (were) => expect([w.app.core.view.picked, changed()]).toEqual([[were[0]], []])],
  ['Escape', ['j', 'Escape'], (were) => expect(marked()).toBe(were[1]), (were) => expect([marked(), changed()]).toEqual([were[1], []])],
  ['l', ['l'], () => expect(!!doc().getElementById(PICKER_ID)).toBe(true), () => expect([!!doc().getElementById(PICKER_ID), changed()]).toEqual([true, []])],
  // (There is no email that it could answer.)
  ['r', ['r', 'j'], (were) => expect(marked()).toBe(were[1]), (were) => expect([marked(), changed()]).toEqual([were[1], []])],
];

describe('with rows in sight a key counts at once, with Gmail still on its way', () => {
  it.each([WORK, HOME, INBOX].flatMap((key) => DOES.map((d) => [key, ...d] as const)))('%s: %s', (key, name, keys, at, later) => {
    (key === WORK ? PACES : [100, 2_000]).forEach((pace, i) => {
      on(key, pace, SEARCH[i % 2], i % 3 === 2);
      const were = rows();
      const when = `${name}, ${pace} ms after`;
      expect(were.length, when).toBeGreaterThan(1);
      expect([marked(), w.app.core.view.key], when).toEqual([were[0], key]);
      press(...keys);
      w.sched.advance(20);
      at(were);
      w.sched.advance(25_000);
      later(were);
      expect([w.app.core.commands.failures, w.app.core.view.key], when).toEqual([[], key]);
      w.dispose();
    });
  });

  it('mail that is not there any more once Gmail has read: what was archived stays so, and nothing else is touched', () => {
    for (const pace of PACES) {
      on(WORK, pace);
      const were = rows();
      // (On the phone, a moment before.)
      w.gmail.elsewhere(were[1]!, { type: 'archive' });
      press('e');
      press('e');
      w.sched.advance(25_000);
      expect([changed().sort(), rows().includes(were[2]!)], `${pace} ms after`).toEqual([[were[0], were[1]].sort(), true]);
      w.dispose();
    }
  });
});
