/**
 * The label log, where the user changed the labels with Gmail itself: its
 * own label menu, the x of a label at the subject, and the Undo in its
 * notice. (What is written down of our own keys: labelLog.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { ACCOUNT, appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { logKey, type LabelChange } from './labelLog';

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const m = (n: number, labels: string[]): Facts => mail('thread-f:' + n, labels, { unread: false });

let w: AppWorld;
afterEach(() => w.dispose());

/** The email comes up in Gmail's reader, and stays there for a while. (Gmail's menu lists the labels there are: the last mail has them all.) */
function reading(seed: number): void {
  w = appWorld([m(3, ['A']), m(2, ['A']), m(0, ['A', 'B', 'C'])], { seed, quirks: { bySelf: 0 } });
  w.sched.advance(10_000);
  w.app.core.open('thread-f:3');
  w.sched.advance(6_000);
  expect(w.gmail.opened).toBe('thread-f:3');
}
function byMouse(el: Element | null | undefined, x = 10): void {
  if (!el) throw new Error('there is nothing to press');
  const view = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  w.gmail.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: x }));
  });
}
/** A press on this label in Gmail's own menu. */
function menu(label: string): void {
  byMouse(w.gmail.doc.querySelector('div.aeH .mw'));
  w.sched.advance(200);
  byMouse(w.gmail.doc.querySelector(`div.J-LC[title="${label}"]`), 50);
}
const undoUp = (): HTMLElement | null => w.gmail.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');
const said = (): string[] => ((w.kept.get(logKey(ACCOUNT)) ?? []) as LabelChange[]).map((e) => `${e.thread.slice(10)}: ${e.before.join()} > ${e.after.join()}`);

describe('a label changed with Gmail itself', () => {
  it("in Gmail's own menu is written down, whether its notice or the label at the subject is there first, and z takes the entry back", () => {
    for (const seed of SEEDS) {
      reading(seed);
      menu('B');
      w.sched.advance(6_000);
      expect([w.gmail.box.get('thread-f:3')!.labels, said()], `seed ${seed}`).toEqual([['A', 'B'], ['3: A > A,B']]);
      w.app.core.undo();
      w.sched.advance(8_000);
      expect([w.gmail.box.get('thread-f:3')!.labels, said()], `seed ${seed}, z`).toEqual([['A'], []]);
      w.dispose();
    }
  });

  it('with the x at the subject is written down', () => {
    for (const seed of SEEDS) {
      reading(seed);
      byMouse(w.gmail.doc.querySelector('.hN[data-name="A"]')!.closest('.ahR')!.querySelector('.hO'));
      w.sched.advance(6_000);
      expect(said(), `seed ${seed}`).toEqual(['3: A > ']);
      w.dispose();
    }
  });

  it("goes out of the log again with Gmail's own Undo", () => {
    for (const seed of SEEDS) {
      reading(seed);
      menu('B');
      for (let n = 0; !undoUp() && n < 60; n++) w.sched.advance(50);
      w.sched.advance(1_500);
      expect(said(), `seed ${seed}`).toEqual(['3: A > A,B']);
      byMouse(undoUp());
      w.sched.advance(6_000);
      expect([w.gmail.box.get('thread-f:3')!.labels, said()], `seed ${seed}, Undo`).toEqual([['A'], []]);
      w.dispose();
    }
  });

  it('one of ours is taken out of the log by that Undo too', () => {
    for (const seed of SEEDS) {
      reading(seed);
      w.app.core.act({ type: 'label', label: 'B', on: true });
      for (let n = 0; !undoUp() && n < 60; n++) w.sched.advance(50);
      w.sched.advance(1_500);
      expect(said(), `seed ${seed}`).toEqual(['3: A > A,B']);
      byMouse(undoUp());
      w.sched.advance(6_000);
      expect([w.gmail.box.get('thread-f:3')!.labels, said()], `seed ${seed}, Undo`).toEqual([['A'], []]);
      w.dispose();
    }
  });
});
