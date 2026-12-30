/**
 * A label picked in Gmail's menu for a row of our list, by a right click,
 * with no email up: there is no subject that shows which label it was. It is
 * a change like one of ours all the same (hands.ts): z is about
 * it, also once Gmail's notice with its Undo is gone. So it is for several
 * that are ticked: that menu has no Apply, and does it at the press (live).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { logKey, type LabelChange } from '../app/labelLog';
import type { Facts, ThreadId } from '../core/types';
import { menuItem } from '../fakepage/hands';
import { rightPress } from '../fakepage/onScreen';
import { ACCOUNT, appWorld, type AppWorld } from '../fakepage/world';
import { ROW } from '../screen/list';
import { mail } from '../sim/world';
import { HOST_ID } from './column';

const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);
const t = (n: number): ThreadId => 'thread-f:' + n;
/** Gmail's notice is there still, or gone, ms after the label was picked. */
const WHILE = 3_000;
const AFTER = 20_000;

let w: AppWorld;
afterEach(() => w.dispose());

/** On the list, with 5 archived a while ago: the change before. */
function list(seed: number): void {
  const m = (n: number, labels: string[]): Facts => mail(t(n), labels, { unread: false });
  w = appWorld([m(5, ['A']), m(3, ['A']), m(2, ['A']), m(1, ['A', 'B'])], { seed, quirks: { bySelf: 0 } });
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
/** A key on our list, and a moment for what comes of it. */
function key(k: string): void {
  const view = w.gmail.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  for (const type of ['keydown', 'keyup']) w.gmail.doc.body.dispatchEvent(new view.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }));
  w.sched.advance(200);
}
/** Label as, in the menu for this row, and this label in what opens beside it. */
function pick(n: number, label: string): void {
  rightPress(w.gmail, w.gmail.doc.querySelector<HTMLElement>(`#${HOST_ID} [${ROW}="${t(n)}"]`)!, 200, 300);
  for (let ms = 0; !menuItem(w.gmail, 'Label as') && ms < 3_000; ms += 20) w.sched.advance(20);
  byMouse(menuItem(w.gmail, 'Label as'));
  w.sched.advance(600);
  byMouse([...w.gmail.doc.querySelectorAll('body > [role="menu"] [title]')].find((el) => el.getAttribute('title') === label));
}
const labels = (n: number): string[] => [w.gmail.box.get(t(n))!.labels, w.app.core.facts(t(n))!.labels].map((l) => [...l].sort().join());
const undoUp = (): boolean => !!w.gmail.doc.querySelector('.b8.UC.bAp #link_undo');
const said = (): string[] => ((w.kept.get(logKey(ACCOUNT)) ?? []) as LabelChange[]).map((e) => `${e.thread.slice(10)}: ${e.before.join()} > ${e.after.join()}`);
const isIn = (n: number): boolean => w.gmail.box.get(t(n))!.inbox;

describe("a label from Gmail's menu for a row, with no email up", () => {
  it.each([
    ['put on', 'B', 'A,B'],
    ['taken off', 'A', ''],
  ])('%s: z takes back that, with Gmail\'s Undo there or gone, and the next z the change before', (_name, label, then) => {
    for (const seed of SEEDS) {
      for (const [ms, there] of [[WHILE, true], [AFTER, false]] as const) {
        const is = `seed ${seed}, z after ${ms} ms`;
        list(seed);
        pick(3, label);
        w.sched.advance(ms);
        expect([labels(3), undoUp(), said()], is).toEqual([[then, then], there, [`3: A > ${then}`]]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([labels(3), isIn(5), said()], is).toEqual([['A', 'A'], false, []]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([labels(3), isIn(5), w.app.core.commands.failures.length], is).toEqual([['A', 'A'], true, 0]);
        w.dispose();
      }
    }
  });

  it.each([
    ['put on', 'B', 'A,B'],
    ['taken off', 'A', ''],
  ])('%s two that are ticked: z takes back both, and the next z the change before', (_name, label, then) => {
    for (const seed of SEEDS) {
      for (const [ms, there] of [[WHILE, true], [AFTER, false]] as const) {
        const is = `seed ${seed}, z after ${ms} ms`;
        list(seed);
        for (const k of ['x', 'j', 'x']) key(k);
        expect(w.app.core.view.picked, is).toEqual([t(3), t(2)]);
        pick(2, label);
        w.sched.advance(ms);
        expect([labels(3), labels(2), undoUp()], is).toEqual([[then, then], [then, then], there]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([labels(3), labels(2), isIn(5)], is).toEqual([['A', 'A'], ['A', 'A'], false]);
        w.app.core.undo();
        w.sched.advance(AFTER);
        expect([labels(3), labels(2), isIn(5), w.app.core.commands.failures.length], is).toEqual([['A', 'A'], ['A', 'A'], true, 0]);
        w.dispose();
      }
    }
  });

  it("in the toolbar's menu a label whose box is pressed, for two that are ticked, is put on by Apply: nothing is changed before that, and z is about the change before", () => {
    list(1);
    const main = w.gmail.doc.querySelector('div[role="main"]')!;
    for (const n of [3, 2]) byMouse(w.gmail.rowEl(t(n))!.querySelector('.oZ-jc'));
    byMouse(main.querySelector('div.T-I.mw.T-I-ax7.L3'));
    w.sched.advance(600);
    byMouse(w.gmail.doc.querySelector('body > [role="menu"].aX1 [title="B"] .J-LC-Jo'), 120);
    w.sched.advance(600);
    expect([w.gmail.doc.querySelector('body > [role="menu"].aX1 [title="B"]')!.getAttribute('aria-checked'), labels(3), labels(2)]).toEqual(['true', ['A', 'A'], ['A', 'A']]);
    w.app.core.undo();
    w.sched.advance(AFTER);
    expect([labels(3), labels(2), isIn(5)]).toEqual([['A', 'A'], ['A', 'A'], true]);
  });

  it("in the toolbar's menu a press on a label beside its name and its box, for two that are ticked, puts it on at once, and z takes it off both", () => {
    list(1);
    const main = w.gmail.doc.querySelector('div[role="main"]')!;
    for (const n of [3, 2]) byMouse(w.gmail.rowEl(t(n))!.querySelector('.oZ-jc'));
    byMouse(main.querySelector('div.T-I.mw.T-I-ax7.L3'));
    w.sched.advance(600);
    byMouse(w.gmail.doc.querySelector('body > [role="menu"].aX1 .J-LC[title="B"]'), 120);
    w.sched.advance(600);
    expect([labels(3), labels(2)]).toEqual([['A,B', 'A,B'], ['A,B', 'A,B']]);
    w.app.core.undo();
    w.sched.advance(AFTER);
    expect([labels(3), labels(2), isIn(5)]).toEqual([['A', 'A'], ['A', 'A'], false]);
  });
});
