/**
 * Gmail is looked at after each small thing that changes on its page, and our
 * list is drawn for it only where a row of Gmail's is another one or says
 * something else (GmailPort.turn): drawing it goes through all of its rows.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Facts } from '../core/types';
import { SIZED } from '../engine/copy';
import { appWorld, type AppWorld } from '../fakepage/world';
import { List, ROW } from '../screen/list';
import { mail } from '../sim/world';

const id = (n: number): string => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(id(n), [], { unread: false, ...more });

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
  vi.restoreAllMocks();
});

/** The app at rest over its inbox. */
function start() {
  const w = (world = appWorld([m(3), m(2), m(1)], { quirks: { bySelf: 0 } }));
  w.sched.advance(30_000);
  const { doc } = w.gmail;
  const draws = vi.spyOn(List.prototype, 'render');
  return {
    w,
    draws,
    row: (n: number) => w.gmail.rowEl(id(n))!,
    ours: (n: number) => doc.querySelector(`[${ROW}="${id(n)}"]`)!,
    /** What Gmail's own code does to its page, and time for whoever hears of it. */
    changed(el: Element, does: () => void) {
      does();
      w.gmail['touch'](el);
      w.sched.advance(20);
    },
  };
}

describe('our list, as things change on the page of Gmail', () => {
  it('is not drawn for what nothing of it is made of', () => {
    const { draws, row, changed } = start();
    for (let i = 0; i < 20; i++) changed(row(2), () => row(2).classList.toggle('some-mark'));
    const bar = row(2).closest('.bGI')!.querySelector('.G-atb')!;
    changed(bar, () => bar.setAttribute('data-some', 'mark'));
    expect(draws).not.toHaveBeenCalled();
  });

  it('is drawn once for words that nobody but the row itself knows of', () => {
    const { draws, row, ours, changed } = start();
    changed(row(2), () => void (row(2).querySelector('.y2')!.textContent = ' - Another beginning'));
    expect(ours(2).querySelector('.y2')!.textContent).toBe(' - Another beginning');
    expect(draws).toHaveBeenCalledTimes(1);
  });

  it('is drawn for what the core hears of', () => {
    const { row, ours, changed } = start();
    changed(row(2), () => row(2).classList.replace('yO', 'zE'));
    expect(ours(2).classList.contains('zE')).toBe(true);
  });

  it('has the height of its rows told as soon as there is one on show, drawn or not', () => {
    const { w, draws, row, changed } = start();
    const { prototype } = w.gmail.doc.defaultView!.HTMLElement;
    vi.spyOn(prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: 0, toJSON: () => ({}) });
    changed(row(1), () => row(1).classList.toggle('some-mark'));
    expect(w.gmail.doc.querySelector('.' + SIZED)).not.toBeNull();
    expect(draws).not.toHaveBeenCalled();
  });
});
