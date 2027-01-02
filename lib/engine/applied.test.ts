/**
 * Labels put on or taken off in Gmail's own label menu, over its list or
 * beside the menu for a row, for one email or for several (hands.ts): a label's
 * name does it at once, its box waits for Apply. z takes back what was done,
 * all of it at once and nothing else, whether Gmail's notice is still to come,
 * is there, or is gone. And what else Gmail's own menus do to mail, also where
 * nothing here has a name for it: z is about that, and never about older mail
 * without a word.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** Gmail's notice is there still, or gone, ms after Apply. */
const WHILE = 3_000;
const AFTER = 20_000;

let w: AppWorld;
afterEach(() => w.dispose());

/** On the list, with 5 archived a while ago: the change before. The second has a label the third has not. */
function list(seed: number, was: Record<number, Partial<Facts>> = {}): void {
  const m = (n: number, labels: string[]): Facts => mail(t(n), labels, { unread: false, ...was[n] });
  w = appWorld([m(5, ['A']), m(3, ['A']), m(2, ['A', 'C']), m(1, ['A', 'B'])], { seed, quirks: { bySelf: 0 } });
  w.sched.advance(10_000);
  w.app.core.actOn([t(5)], { type: 'archive' });
  w.sched.advance(AFTER);
}
function byMouse(el: Element | null | undefined, at = 50): void {
  if (!el) throw new Error('there is nothing to press');
  const view = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, clientX: at, clientY: at }));
  });
}
const labels = (n: number): string[] => [w.gmail.box.get(t(n))!.labels, w.app.core.facts(t(n))!.labels].map((l) => [...l].sort().join());
const isIn = (n: number): boolean => w.gmail.box.get(t(n))!.inbox;
/** A word in the menu's filter box: only the labels with that in them stand there. */
function looks(menu: Element, word: string): void {
  const view = w.gmail.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent; Event: typeof Event };
  // (The stand-in takes a key in the box itself for one nobody asked for.)
  menu.dispatchEvent(new view.KeyboardEvent('keydown', { key: word, bubbles: true }));
  const box = menu.querySelector<HTMLInputElement>('input.bqf')!;
  box.value = word;
  box.dispatchEvent(new view.Event('input', { bubbles: true }));
  w.sched.advance(200);
}
/** An entry of Gmail's menu for a row, which is for all that is ticked. */
function ofRow(what: string, n: number): void {
  const { gmail } = w;
  const view = gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  gmail.byUser(() => gmail.rowEl(t(n))!.dispatchEvent(new view.MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 300, clientY: 200 })));
  w.sched.advance(100);
  byMouse(gmail.doc.querySelector(`[data-what="${what}"]`), 210);
}
type Menu = 'over the list' | 'of a row';
/** Gmail's label menu for these. */
function opens(which: Menu, those: readonly number[]): Element {
  const { gmail } = w;
  for (const n of those) byMouse(gmail.rowEl(t(n))!.querySelector('.oZ-jc'));
  if (which === 'over the list') byMouse(gmail.doc.querySelector('div[role="main"] div.T-I.mw.T-I-ax7.L3'));
  else ofRow('label', those[0]!);
  w.sched.advance(600);
  return gmail.doc.querySelector('body > [role="menu"].aX1')!;
}
const nameOf = (menu: Element, label: string): Element => menu.querySelector(`[title="${label}"] .fake-name`)!;
const boxOf = (menu: Element, label: string): Element => menu.querySelector(`[title="${label}"] .J-LC-Jo`)!;
/** The menu for the third and the second, the boxes of these labels pressed in it as often as they are named, and Apply. */
function applies(names: readonly string[], find?: string, which: Menu = 'over the list'): void {
  const menu = opens(which, [3, 2]);
  for (const name of names) {
    byMouse(boxOf(menu, name), 120);
    w.sched.advance(200);
    if (find) looks(menu, find);
  }
  byMouse(menu.querySelector('.J-JK:not([act])'), 130);
}

describe("Apply in Gmail's label menu, for two", () => {
  it.each<[string, string[], string, string]>([
    ['one put on', ['B'], 'A,B', 'A,B,C'],
    ['one taken off', ['A'], '', 'C'],
    ['one that only some have, put on', ['C'], 'A,C', 'A,C'],
    ['one that only some have, taken off', ['C', 'C'], 'A', 'A'],
    ['two', ['B', 'A'], 'B', 'B,C'],
    ['three', ['B', 'A', 'C'], 'B,C', 'B,C'],
    ['one, and another that is left as it was', ['B', 'A', 'A'], 'A,B', 'A,B,C'],
  ])("%s: one z takes back all of it, and the next z the change before", (_name, names, third, second) => {
    for (const seed of [1, 2, 3]) {
      for (const ms of [20, 700, WHILE, AFTER]) {
        const is = `seed ${seed}, z after ${ms} ms`;
        list(seed);
        applies(names);
        w.sched.advance(ms);
        if (ms >= WHILE) expect([labels(3), labels(2)], is).toEqual([[third, third], [second, second]]);
        w.app.core.undo();
        expect([w.app.core.facts(t(3))!.labels.length, w.app.core.facts(t(2))!.labels.length], is).toEqual([1, 2]);
        w.sched.advance(AFTER);
        expect([labels(3), labels(2), isIn(5)], is).toEqual([['A', 'A'], ['A,C', 'A,C'], false]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([labels(3), labels(2), isIn(5), w.app.core.commands.failures.length], is).toEqual([['A', 'A'], ['A,C', 'A,C'], true, 0]);
        w.dispose();
      }
    }
  });

  it('a label that a word in the filter box has taken out of the menu again is known all the same', () => {
    for (const ms of [20, AFTER]) {
      list(1);
      applies(['B'], 'C');
      w.sched.advance(ms);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([labels(3), labels(2), isIn(5)], `z after ${ms} ms`).toEqual([['A', 'A'], ['A,C', 'A,C'], false]);
      w.dispose();
    }
  });
});

describe.each<[Menu, number[]]>([
  ['over the list', [3, 2]],
  ['over the list', [3]],
  ['of a row', [3, 2]],
  ['of a row', [3]],
])("Gmail's label menu %s, for %j", (which, those) => {
  /** Whether each has B: in Gmail, and as we know it. */
  const hasB = (): string => those.map((n) => labels(n).map((l) => l.includes('B')).join()).join(' ');
  const all = (is: boolean): string => those.map(() => `${is},${is}`).join(' ');

  it.each<[string, (menu: Element) => void]>([
    ['the name of a label', (menu) => byMouse(nameOf(menu, 'B'), 120)],
    ['its box, and Apply', (menu) => (byMouse(boxOf(menu, 'B'), 120), w.sched.advance(200), byMouse(menu.querySelector('.J-JK:not([act])'), 130))],
  ])('%s: z takes it back, and the next z the change before', (_name, does) => {
    for (const ms of [20, 700, AFTER]) {
      const is = `z after ${ms} ms`;
      list(1);
      does(opens(which, those));
      w.sched.advance(ms);
      if (ms === AFTER) expect(hasB(), is).toBe(all(true));
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([hasB(), isIn(5)], is).toEqual([all(false), false]);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([hasB(), isIn(5), w.app.core.commands.failures.length], is).toEqual([all(false), true, 0]);
      w.dispose();
    }
  });

  it('a box that is pressed, and the menu closed without Apply: our list never says it was done, and z is for the change before', () => {
    list(1);
    let said = 0;
    w.app.core.watch(() => void (said += Number(those.some((n) => w.app.core.facts(t(n))!.labels.includes('B')))));
    byMouse(boxOf(opens(which, those), 'B'), 120);
    w.sched.advance(900);
    byMouse(w.gmail.doc.body, 700);
    w.sched.advance(AFTER);
    expect([said, hasB()]).toEqual([0, all(false)]);
    w.app.core.undo();
    w.sched.advance(AFTER);
    expect([hasB(), isIn(5)]).toEqual([all(false), true]);
  });
});

describe.each([[[3, 2]], [[3]]])('a word in the filter box and Enter, for %j', (those) => {
  it('is that label, and z takes it back', () => {
    for (const ms of [20, 700, AFTER]) {
      list(1);
      const menu = opens('over the list', those);
      looks(menu, 'B');
      const view = w.gmail.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
      w.gmail.byUser(() => menu.querySelector('input.bqf')!.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true })));
      expect(those.map((n) => labels(n)[0]!.includes('B'))).toEqual(those.map(() => true));
      w.sched.advance(ms);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([those.map((n) => labels(n).join('|').includes('B')), isIn(5)], `z after ${ms} ms`).toEqual([those.map(() => false), false]);
      w.dispose();
    }
  });
});

describe("what else is picked in Gmail's own menus", () => {
  const tick = (those: readonly number[]): void => those.forEach((n) => byMouse(w.gmail.rowEl(t(n))!.querySelector('.oZ-jc')));
  const row = (what: string, ...those: number[]) => (): void => (tick(those), ofRow(what, those[0]!));
  const move = (to: string) => (): void => {
    row('move', 3)();
    w.sched.advance(600);
    byMouse([...w.gmail.doc.querySelectorAll(`body > [role="menu"] [title="${to}"]`)].at(-1), 120);
  };
  const more = (words: string, ...those: number[]) => (): void => {
    w.app.engine.gmails.run('more', those.map(t), w.gmail.doc.body);
    w.sched.advance(2_500);
    byMouse([...w.gmail.doc.querySelectorAll('body > .fake-more .J-N')].find((it) => it.textContent === words), 120);
  };
  const name = (label: string, ...those: number[]) => (): void => byMouse(nameOf(opens('over the list', those), label), 120);
  const snooze = (): void => {
    row('snooze', 3)();
    w.sched.advance(600);
    byMouse([...w.gmail.doc.querySelectorAll('body > .brx .J-N')].find((it) => it.textContent === 'Tomorrow'), 120);
  };
  const key = (k: 'key:=' | 'key:-') => (): void => void w.app.engine.gmails.run(k, [t(3), t(2)], w.gmail.doc.body);
  /** All there is to say of the third and the second in Gmail. */
  const state = (): string => [3, 2].map((n) => { const f = w.gmail.box.get(t(n))!; return [f.inbox, [...f.labels].sort().join('+'), f.unread, f.starred, f.important ?? false, w.gmail.category.get(t(n)) ?? ''].join(); }).join(' ');

  const star: Record<number, Partial<Facts>> = { 3: { starred: true } };
  const unread: Record<number, Partial<Facts>> = { 3: { unread: true } };
  /** What is left of it to be taken back once Gmail's Undo is gone: nothing but that Undo does it, or its opposite. */
  type After = 'stays' | 'goes back';
  const said = (): string[] => w.app.notice.told.map((n) => n.words);
  it.each<[string, () => void, After, Record<number, Partial<Facts>>?]>([
    ['the name of a category', name('Social', 3, 2), 'stays'],
    ['the name of a category, for one', name('Social', 3), 'stays'],
    ["the name of a category, in a row's menu", () => byMouse(nameOf(opens('of a row', [3]), 'Social'), 120), 'stays'],
    ['a category alone, by Apply', () => applies(['Social']), 'stays'],
    ['the name of a label only one of two has', name('C', 3, 2), 'stays'],
    ['Move to a category', move('Social'), 'stays'],
    ['Move to a label', move('B'), 'stays'],
    ['Mark as important', more('Mark as important', 3), 'stays'],
    ['Mark as not important', more('Mark as not important', 3), 'stays', { 3: { important: true } }],
    ['the key for important', key('key:='), 'stays'],
    ['the key for not important', key('key:-'), 'stays', { 3: { important: true }, 2: { important: true } }],
    ['Mute', row('mute', 3), 'stays'],
    ['Snooze', snooze, 'stays'],
    ['Add star, where one of two has one', more('Add star', 3, 2), 'stays', star],
    ['Mark as read', row('read', 3), 'goes back', unread],
    ['Mark as unread', row('unread', 3, 2), 'goes back'],
    ['Mark as read, under More', more('Mark as read', 3), 'goes back', unread],
    ['Mark as unread, under More', more('Mark as unread', 3, 2), 'goes back'],
    ['Add star', more('Add star', 3, 2), 'goes back'],
    ['Remove star', more('Remove star', 3), 'goes back', star],
  ])('%s: z is about that, and the next z about the change before', (_name, does, after, was) => {
    for (const seed of [1, 2, 3]) {
      for (const ms of [WHILE, AFTER]) {
        const is = `seed ${seed}, z after ${ms} ms`;
        list(seed, was);
        w.gmail.keys = true;
        const before = state();
        does();
        w.sched.advance(ms);
        const then = state();
        expect(then, is).not.toBe(before);
        const stays = ms === AFTER && after === 'stays';
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([state(), isIn(5), said()], is).toEqual([stays ? then : before, false, stays ? ["Couldn't undo."] : []]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect(isIn(5), is).toBe(true);
        w.dispose();
      }
    }
  });

  it.each<[string, () => void]>([
    ['in the menu of a row', row('read', 3, 2)],
    ['under More', more('Mark as read', 3, 2)],
  ])('Mark as read %s, where only one of two was unread, is not taken back by marking both as unread', (_name, does) => {
    list(1, unread);
    const before = state();
    does();
    w.sched.advance(AFTER);
    const then = state();
    expect(then).not.toBe(before);
    w.app.core.undo();
    w.sched.advance(AFTER);
    expect([state(), isIn(5), said()]).toEqual([then, false, ["Couldn't undo."]]);
    w.app.core.undo();
    w.sched.advance(AFTER);
    expect(isIn(5)).toBe(true);
  });

  it('a label and a category by one Apply: z takes the label back, says that not all of it is, and the next z is about the change before', () => {
    for (const ms of [WHILE, AFTER]) {
      const is = `z after ${ms} ms`;
      list(1);
      applies(['Social', 'B']);
      w.sched.advance(ms);
      expect([labels(3), labels(2)], is).toEqual([['A,B', 'A,B'], ['A,B,C', 'A,B,C']]);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([labels(3), labels(2), w.gmail.category.get(t(3)), isIn(5), said()], is).toEqual([['A', 'A'], ['A,C', 'A,C'], 'Social', false, ["Couldn't undo."]]);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect(isIn(5), is).toBe(true);
      w.dispose();
    }
  });

  it.each<[string, () => void]>([
    ['Print', more('Print', 3)],
    ['Reply', row('reply', 3)],
    ['Add to Tasks', row('tasks', 3)],
    ['Manage labels', () => byMouse(opens('over the list', [3]).querySelector('[act="78"]'), 120)],
  ])('%s changes no mail: z is about the change before', (_name, does) => {
    for (const ms of [1_000, AFTER]) {
      list(1);
      const before = state();
      does();
      w.sched.advance(ms);
      w.app.core.undo();
      w.sched.advance(AFTER);
      expect([state(), isIn(5), said()], `z after ${ms} ms`).toEqual([before, true, []]);
      w.dispose();
    }
  });
});
