/**
 * Gmail's buttons over a list say themselves when they can be pressed, once
 * several rows were ticked (ready.ts): each of those we press is pressed in the
 * moment it can be, and not sooner. In the inbox's own list and in one Gmail
 * was sent to behind ours, for one row and for several, whether or not a button
 * has such a word at all.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { labelView, type Facts, type Op, type ThreadId } from '../../core/types';
import type { FakePage } from '../../fakepage/page';
import { pageStarted, type PageWorld } from '../../fakepage/world';
import { mail } from '../../sim/world';
import { isOff, menusOf } from '../dom';
import { PLACING } from '../menu';
import { OFF_MS, Ready } from './ready';
import type { GmailsAct } from './gmails';
import { SEVERAL_MS } from './ticks';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n = 9): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), ['A'], { unread: false }));
const SEEDS = [1, 2];

let w: PageWorld;
/** When a button of the toolbar over a list was pressed, whether it said by then that it can be, and since when it did. */
let presses: { at: number; act: string; off: boolean; since: number | null }[];
afterEach(() => w.dispose());

function world(greys: FakePage['greys'], seed: number, page?: number, mails = box(), gathers = false): void {
  w = pageStarted(mails, { seed, page, gathers, screen: gathers, quirks: { bySelf: 0 } });
  w.gmail.moves = true;
  w.gmail.labels = ['A', 'B'];
  w.gmail.greys = greys;
  // (When they begin to say so is not known: in some runs with the tick itself.)
  if (seed % 2) w.gmail.greysMs = 0;
  presses = [];
  const { doc } = w.gmail;
  const freed = new Map<Element, number>();
  const { env } = w.engine as unknown as { env: { attr(el: Element, name: string, fn: () => void): () => void } };
  const seen = new Set<Element>();
  const follow = (): void => {
    for (const b of doc.querySelectorAll('div[role="main"] [gh="tm"] .T-I')) {
      if (seen.has(b)) continue;
      seen.add(b);
      env.attr(b, 'aria-disabled', () => void (isOff(b) ? freed.delete(b) : freed.set(b, w.sched.now)));
    }
  };
  follow();
  doc.addEventListener('click', follow, true);
  doc.addEventListener('mouseup', (e) => {
    const b = (e.target as Element).closest('div[role="main"] [gh="tm"] .T-I');
    if (b && b.getAttribute('act') !== '20') presses.push({ at: w.sched.now, act: b.getAttribute('act') || b.getAttribute('title')!, off: isOff(b), since: freed.get(b) ?? null });
  }, true);
}
const seen = (): boolean => !w.gmail.doc.documentElement.hasAttribute(PLACING) && menusOf(w.gmail.doc).some((m) => m.style.display !== 'none' && m.style.visibility !== 'hidden' && !m.hasAttribute('data-tidings-away'));
function until(so: () => boolean, ms = 4000): number {
  for (let n = 0; n <= ms; n++) {
    if (so()) return n;
    w.sched.advance(1);
  }
  return Infinity;
}
const escape = (): void => {
  const view = w.gmail.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  w.gmail.byUser(() => (w.gmail.doc.activeElement ?? w.gmail.doc.body).dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true } as KeyboardEventInit)));
};
const run = (act: GmailsAct, ...ids: number[]): void => w.engine.gmails.run(act, ids.map(t), w.gmail.doc.createElement('div'));

const MENUS: GmailsAct[] = ['snooze', 'move', 'more'];
const CHANGES: [string, Op][] = [
  ['7', { type: 'archive' }],
  ['2', { type: 'read', on: false }],
  ['Labels', { type: 'label', label: 'B', on: true }],
];

describe('a menu for several rows', () => {
  it.each(MENUS)('%s: its button is pressed once, in the moment in which it says that it can be, the first time and every other', (act) => {
    for (const greys of ['menus', 'all'] as const)
      for (const seed of SEEDS) {
        world(greys, seed);
        for (const ids of [[3, 2], [5, 4, 3], [7, 2]]) {
          presses = [];
          run(act, ...ids);
          const ms = until(seen);
          expect(presses.map((p) => [p.off, p.at - (p.since ?? -1)]), `seed ${seed}`).toEqual([[false, 0]]);
          // (The toolbar takes 110 at the most, and the menu 40.)
          expect(ms).toBeLessThan(170);
          escape();
          w.sched.advance(1200);
          expect([w.gmail.ticks(), w.engine.gmails.busy]).toEqual([[], false]);
        }
        w.dispose();
      }
    world('none', 1);
  });

  it.each(MENUS)('%s: a button without such a word is pressed as before: once, a while after the ticks', (act) => {
    for (const seed of SEEDS) {
      world('none', seed);
      const from = w.sched.now;
      run(act, 3, 2);
      expect(until(seen)).toBeLessThan(120);
      expect(presses.map((p) => [p.off, p.at - from >= SEVERAL_MS])).toEqual([[false, true]]);
      w.dispose();
    }
    world('none', 1);
  });

  it.each(MENUS)('%s for one row does not wait for anything', (act) => {
    world('all', 1);
    run(act, 3);
    expect(until(seen)).toBeLessThan(60);
    expect(presses.length).toBe(1);
  });

  it('of a list Gmail was sent to behind ours: the same', () => {
    for (const greys of ['menus', 'all'] as const)
      for (const act of MENUS) {
        world(greys, 1, 3);
        w.sched.advance(20_000);
        for (const ids of [[5, 4], [2, 1]]) {
          presses = [];
          run(act, ...ids);
          expect(until(seen, 8000)).toBeLessThan(8000);
          expect(presses.map((p) => [p.off, p.at - (p.since ?? -1)]), act).toEqual([[false, 0]]);
          escape();
          w.sched.advance(4000);
        }
        w.dispose();
      }
    world('none', 1);
  });
});

describe('a change to several rows', () => {
  it.each(CHANGES)('by the button %s: it is not pressed while it says that it cannot be, and the change is made', (act, op) => {
    for (const greys of ['none', 'menus', 'all'] as const)
      for (const seed of SEEDS) {
        world(greys, seed);
        for (const ids of [[3, 2], [5, 4]]) {
          presses = [];
          w.gmail.did.length = 0;
          w.core.actOn(ids.map(t), op);
          expect(until(() => w.gmail.did.length > 0), `${greys}, seed ${seed}`).toBeLessThan(400);
          expect(presses.filter((p) => p.act === act).map((p) => p.off)).toEqual([false]);
          w.sched.advance(3000);
          expect(w.gmail.ticks()).toEqual([]);
        }
        w.dispose();
      }
    world('none', 1);
  });

  it('in the list of a search behind ours: the same', () => {
    const mails = Array.from({ length: 30 }, (_, i) => mail(t(100 - i), [i % 3 ? 'News' : 'Work']));
    world('all', 1, 10, mails, true);
    const view = labelView('Work');
    w.core.show(view, 'panel');
    presses = [];
    w.core.clear({ type: 'archive' });
    until(() => !w.core.commands.open().length, 60_000);
    w.sched.drain();
    expect([w.gmail.did.map((d) => `${d.op.type} ${d.ids.length}`), presses.map((p) => [p.act, p.off]), w.core.failures(), w.gmail.ticks()]).toEqual([['archive 10'], [['7', false]], [], []]);
  });
});

describe('a button', () => {
  /** A button with nothing else about it, whose word is ours to say. */
  function one(): { b: HTMLElement; ready: Ready; says: (off: boolean, by?: 'aria-disabled' | 'class') => void; looks: () => number } {
    world('none', 1);
    const b = w.gmail.doc.createElement('div');
    const { env } = w.engine as unknown as { env: ConstructorParameters<typeof Ready>[0] };
    let n = 0;
    const page = w.gmail as unknown as { set(el: Element, name: string, value: string): void };
    return { b, ready: new Ready(env, () => n++), looks: () => n, says: (off, by = 'aria-disabled') => (page.set(b, by, by === 'class' ? (off ? 'T-I T-I-JE' : 'T-I') : String(off)), w.sched.advance(0)) };
  }

  it('that says it cannot be pressed for longer than anyone waits is pressed all the same', () => {
    const { b, ready, says, looks } = one();
    says(true);
    expect(ready.can(b, w.sched.now)).toBe(false);
    const from = w.sched.now;
    w.sched.advance(OFF_MS - 1);
    expect(ready.can(b, from)).toBe(false);
    w.sched.advance(1);
    // (Whoever wants to press it gets to look at that very moment.)
    expect([ready.can(b, from), looks()]).toEqual([true, 1]);
  });

  it.each(['aria-disabled', 'class'] as const)('that says so by its %s: whoever wants it looks in the moment it says otherwise, also where it did not yet as it was asked first', (by) => {
    const { b, ready, says, looks } = one();
    const from = w.sched.now;
    expect(ready.can(b, from, 65)).toBe(false);
    w.sched.advance(5);
    says(true, by);
    w.sched.advance(20);
    expect([ready.can(b, from, 65), looks()]).toEqual([false, 0]);
    says(false, by);
    expect([looks(), ready.can(b, from, 65)]).toEqual([1, true]);
    // (It is not followed any more.)
    says(true, by);
    says(false, by);
    expect(looks()).toBe(1);
  });

  it('is asked anew for other ticks: what it said before those is no word on them', () => {
    const { b, ready, says } = one();
    const from = w.sched.now;
    says(true);
    expect(ready.can(b, from, 65)).toBe(false);
    w.sched.advance(10);
    says(false);
    const later = w.sched.now;
    expect(ready.can(b, later, 65)).toBe(false);
    w.sched.advance(65);
    expect(ready.can(b, later, 65)).toBe(true);
  });
});
