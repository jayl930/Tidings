/**
 * A click on a row of our list while its rows are on the move: what was under
 * the pointer as the button went down is what it is about (lib/screen/list.ts).
 * The browser goes by where both halves of it landed: with the button up over
 * another row its click is on neither, but on what holds them both, and where
 * the row was drawn anew in between there is none.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID } from '../engine/column';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const MAILS: Facts[] = [mail(t(6), ['Work']), mail(t(5), ['Work']), mail(t(4), ['Work']), mail(t(3), ['News']), mail(t(2), ['News']), mail(t(1), ['News'])];

/** The inbox on our screen, at rest. */
function up(mails = MAILS): AppWorld {
  const w = appWorld(mails, { quirks: { bySelf: 0 } });
  w.sched.advance(10_000);
  w.app.core.show('inbox', 'list');
  w.sched.advance(1000);
  return w;
}
const doc = (w: AppWorld): Document => w.gmail.doc;
const list = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const rowOf = (w: AppWorld, n: number): HTMLElement => list(w).querySelector<HTMLElement>(`[${ROW}="${t(n)}"]`)!;
const shown = (w: AppWorld): string => [...list(w).querySelectorAll(`[${ROW}]`)].map((r) => num(r.getAttribute(ROW))).join(' ');
const reads = (w: AppWorld): string => num(w.app.core.view.open);
/** One event of the mouse, at a point `x` px from the left. */
function mouse(w: AppWorld, type: string, el: Element, x = 100, y = 200): void {
  const win = doc(w).defaultView!;
  el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: x, clientY: y }) as unknown as Event);
}

/** What a browser has and the made page has not: rows that can be moved, 40 px high from 100 px down, `down` px lower than their place. */
function moving(w: AppWorld, down: () => number): () => void {
  const proto = (doc(w).defaultView as unknown as { HTMLElement: typeof HTMLElement }).HTMLElement.prototype;
  const rows = (): HTMLElement[] => [...list(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
  proto.animate = () => ({ startTime: null, finished: new Promise(() => {}), cancel: () => {}, effect: null, onfinish: null }) as unknown as Animation;
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 400 });
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const i = rows().indexOf(this.closest<HTMLElement>(`[${ROW}]`)!);
    const top = i < 0 ? 100 : 100 + i * 40 + down();
    return { top, bottom: top + 40, height: 40, left: 0, right: 900, width: 900 } as DOMRect;
  };
  return () => ['animate', 'clientHeight', 'getBoundingClientRect'].forEach((name) => Reflect.deleteProperty(proto, name));
}

describe('a click on a row while the rows move', () => {
  it('opens the row whose place it is in, where that one is still rising into it', () => {
    for (const [ms, opens] of [[100, 'none'], [300, '2']] as const) {
      const w = up([mail(t(4), ['Work']), mail(t(3), ['News']), mail(t(2), ['News']), mail(t(1), ['News'])]);
      let down = 0;
      const undo = moving(w, () => down);
      try {
        w.app.core.show('label:Work', 'panel');
        w.sched.advance(1000);
        w.app.core.clear({ type: 'archive' });
        // (The row of the bundle that goes takes 240 ms, and then those of the next one rise 8 px in 260 ms.)
        w.sched.advance(ms);
        expect(shown(w)).toBe('3 2 1');
        down = 5;
        const body = rowOf(w, 2).parentElement!;
        for (const type of ['mousedown', 'mouseup', 'click']) mouse(w, type, body, 300, 142);
        w.sched.advance(3000);
        expect(reads(w), `${ms} ms after the key`).toBe(opens);
      } finally {
        undo();
        w.dispose?.();
      }
    }
  });

  it('opens the one the button went down on, where another one is there as it goes up', () => {
    const w = up();
    mouse(w, 'mousedown', rowOf(w, 5));
    // (The one above it leaves, and it goes up.)
    w.app.core.actOn([t(6)], { type: 'archive' });
    w.sched.advance(20);
    expect(shown(w)).toBe('5 4 3 2 1');
    mouse(w, 'mouseup', rowOf(w, 4));
    mouse(w, 'click', rowOf(w, 4).parentElement!);
    w.sched.advance(2000);
    expect(reads(w)).toBe('5');
    w.dispose?.();
  });

  it('opens it also where the browser sends no click at all, and only once where it does', () => {
    const w = up();
    let opened = 0;
    const { open } = w.app.core;
    w.app.core.open = (id) => (opened++, open.call(w.app.core, id));
    mouse(w, 'mousedown', rowOf(w, 5));
    mouse(w, 'mouseup', rowOf(w, 6));
    w.sched.advance(10);
    expect([reads(w), opened]).toEqual(['5', 1]);
    w.app.core.close();
    w.sched.advance(3000);
    for (const type of ['mousedown', 'mouseup', 'click']) mouse(w, type, rowOf(w, 4));
    w.sched.advance(3000);
    expect([reads(w), opened]).toEqual(['4', 2]);
    w.dispose?.();
  });

  it('puts the star on the one whose star it went down on', () => {
    const w = up();
    mouse(w, 'mousedown', rowOf(w, 5).querySelector('td.apU')!);
    mouse(w, 'mouseup', rowOf(w, 6).querySelector('td.apU')!);
    mouse(w, 'click', rowOf(w, 6).parentElement!);
    w.sched.advance(5000);
    expect(MAILS.filter((f) => w.gmail.box.get(f.id)!.starred).map((f) => num(f.id))).toEqual(['5']);
    expect(reads(w)).toBe('none');
    w.dispose?.();
  });

  it('is about nothing where that row has left meanwhile, or the mouse was dragged, or was put down beside the rows', () => {
    const w = up();
    mouse(w, 'mousedown', rowOf(w, 5).querySelector('td.apU')!);
    w.app.core.actOn([t(5)], { type: 'archive' });
    mouse(w, 'mouseup', rowOf(w, 4));
    mouse(w, 'click', rowOf(w, 4).parentElement!);
    w.sched.advance(3000);
    expect([reads(w), w.gmail.box.get(t(5))!.starred]).toEqual(['none', false]);
    mouse(w, 'mousedown', rowOf(w, 4), 100);
    mouse(w, 'mouseup', rowOf(w, 4), 160);
    mouse(w, 'click', rowOf(w, 4), 160);
    w.sched.advance(3000);
    expect(reads(w)).toBe('none');
    mouse(w, 'mousedown', rowOf(w, 4).parentElement!);
    mouse(w, 'mouseup', rowOf(w, 3));
    mouse(w, 'click', rowOf(w, 4).parentElement!);
    w.sched.advance(3000);
    expect(reads(w)).toBe('none');
    w.dispose?.();
  });

  it('that was let go somewhere else leaves nothing behind for the next one', () => {
    const w = up();
    mouse(w, 'mousedown', rowOf(w, 5), 100);
    mouse(w, 'mouseup', doc(w).body, 600);
    w.sched.advance(100);
    mouse(w, 'click', rowOf(w, 4), 0);
    w.sched.advance(3000);
    expect(reads(w)).toBe('4');
    w.dispose?.();
  });
});
