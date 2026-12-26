/**
 * Whose Gmail's label menu is, where that could be mistaken (menu.ts): ours is
 * never in sight, also while our picture of an email shows a Labels button that
 * was open as it was taken. And the user's own is gone once they closed it.
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { AWAY, labelButtonAt, labelButtons, labelMenu, readerLabels, STILL_ID } from './dom';
import { VEIL } from './menu';

const t = (n: number): ThreadId => 'thread-f:' + n;
const doc = (w: AppWorld): Document => w.gmail.doc;

function reading(seed = 1): AppWorld {
  const w = appWorld([4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false })), { split: true, seed, quirks: { bySelf: 0 } });
  w.gmail.labels = ['A', 'B'];
  w.sched.advance(5_000);
  w.app.core.open(t(3));
  w.sched.advance(3_000);
  expect(w.gmail.opened).toBe(t(3));
  return w;
}
/** A label menu is on show, and neither put away nor kept out of sight. */
const inSight = (w: AppWorld): boolean => labelMenu(doc(w)) !== null && !doc(w).documentElement.hasAttribute(VEIL);

describe('ours', () => {
  it('a label for an email that is deleted a moment later: its menu is not seen, though the picture of that email shows the Labels button as it was', () => {
    let pictures = 0;
    for (let ms = 0; ms <= 60; ms += 4) {
      const w = reading(ms + 1);
      w.app.core.act({ type: 'label', label: 'B', on: true }, 'next');
      w.sched.advance(ms);
      w.app.core.act({ type: 'trash' }, 'next');
      let seen = 0;
      for (let i = 0; i < 1_500; i++) {
        w.sched.advance(1);
        const copy = doc(w).querySelector(`#${STILL_ID} .mw[aria-expanded="true"]:has(.asb)`);
        if (copy) {
          pictures++;
          expect([labelButtons(doc(w)).includes(copy as HTMLElement), labelButtonAt(copy.firstElementChild)]).toEqual([false, null]);
        }
        if (inSight(w)) seen++;
      }
      w.sched.advance(8_000);
      const f = w.gmail.box.get(t(3))!;
      expect([ms, seen, f.labels.includes('B'), f.trash]).toEqual([ms, 0, true, true]);
      w.dispose();
    }
    expect(pictures).toBeGreaterThan(0);
  }, 60_000);
});

describe("the user's own", () => {
  const button = (w: AppWorld): HTMLElement => readerLabels(doc(w))!;
  const menu = (w: AppWorld): HTMLElement => [...doc(w).querySelectorAll<HTMLElement>('body > .aX1')].at(-1)!;
  function mouse(w: AppWorld, el: Element): void {
    const win = doc(w).defaultView!;
    for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, composed: true }) as unknown as Event);
  }
  const escape = (w: AppWorld): void =>
    void (doc(w).activeElement ?? doc(w).body).dispatchEvent(new (doc(w).defaultView!.KeyboardEvent)('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
  const ways: Record<string, (w: AppWorld) => void> = { Escape: escape, 'the mouse beside it': (w) => mouse(w, doc(w).body), 'its button': (w) => mouse(w, button(w)) };

  it.each(Object.keys(ways))('closed for the first time it does not come back into sight, and opens as ever the next time (%s)', (how) => {
    const w = reading();
    for (const ms of [40, 300, 2_500]) {
      mouse(w, button(w));
      w.sched.advance(60);
      expect([ms, inSight(w), menu(w).contains(doc(w).activeElement)]).toEqual([ms, true, true]);
      w.sched.advance(ms);
      ways[how]!(w);
      let seen = 0;
      for (let i = 0; i < ms + 200; i++) {
        w.sched.advance(1);
        if (inSight(w) || menu(w).contains(doc(w).activeElement)) seen++;
      }
      expect([ms, seen, w.app.core.view.open]).toEqual([ms, 0, t(3)]);
    }
    // A label of ours works with it right after that.
    w.app.core.act({ type: 'label', label: 'B', on: true }, 'next');
    w.sched.advance(2_000);
    expect([inSight(w), w.gmail.box.get(t(3))!.labels]).toEqual([false, ['A', 'B']]);
    w.dispose();
  });

  it('one that stands there although Gmail counts it as closed goes at the next Escape', () => {
    const w = reading();
    mouse(w, button(w));
    w.sched.advance(60);
    // (Gmail closed it, and it came back, with nothing pressed that we could have heard: nothing Gmail does takes it away.)
    const back = menu(w).cloneNode(true) as HTMLElement;
    menu(w).replaceWith(back);
    button(w).setAttribute('aria-expanded', 'false');
    back.querySelector('input')!.focus();
    w.sched.advance(500);
    expect([inSight(w), menu(w) === back]).toEqual([true, true]);
    escape(w);
    w.sched.advance(1);
    expect([inSight(w), menu(w).hasAttribute(AWAY)]).toEqual([false, true]);
    w.dispose();
  });
});
