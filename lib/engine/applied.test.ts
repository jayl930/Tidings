/**
 * Labels put on or taken off several emails with the menu over Gmail's own
 * list, which waits for its Apply (hands.ts). z takes back what that Apply
 * did, all of it at once and nothing else, whether Gmail's notice is still to
 * come, is there, or is gone.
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
function list(seed: number): void {
  const m = (n: number, labels: string[]): Facts => mail(t(n), labels, { unread: false });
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
/** The menu over Gmail's list for the third and the second, these labels pressed in it as often as they are named, and Apply. */
function applies(names: readonly string[], find?: string): void {
  for (const n of [3, 2]) byMouse(w.gmail.rowEl(t(n))!.querySelector('.oZ-jc'));
  byMouse(w.gmail.doc.querySelector('div[role="main"] div.T-I.mw.T-I-ax7.L3'));
  w.sched.advance(600);
  const menu = w.gmail.doc.querySelector('body > [role="menu"].aX1')!;
  for (const name of names) {
    byMouse(menu.querySelector(`[title="${name}"]`), 120);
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
