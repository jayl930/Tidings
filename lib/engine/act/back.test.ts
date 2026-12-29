/**
 * A menu of Gmail's for mail that z has only just brought back: our list has it
 * at once, and Gmail a moment later, or a while later where it has to be told of
 * each by itself (gmails.ts, far.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../../core/types';
import { appWorld, type AppWorld } from '../../fakepage/world';
import { mail } from '../../sim/world';
import { menusOf } from '../dom';
import { PLACING } from '../menu';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (labels: string[]): Facts[] => Array.from({ length: 30 }, (_, i) => mail(t(30 - i), labels, { unread: false }));

let w: AppWorld;
let said: string[];
let went: Set<string>;
afterEach(() => w.dispose());
function up(labels: string[], seed: number): void {
  w = appWorld(box(labels), { page: 10, seed, quirks: { bySelf: 0 } });
  w.gmail.moves = w.gmail.keys = true;
  w.sched.advance(20_000);
  said = [];
  went = new Set();
  const tell = w.app.engine.onWords;
  w.app.engine.onWords = (words) => (said.push(words), tell?.(words));
  w.gmail.env.onHash(() => void went.add(w.gmail.env.hash().replace(/\/.*/, '')));
}
function key(k: string): void {
  const { doc } = w.gmail;
  const win = doc.defaultView!;
  w.gmail.byUser(() => {
    for (const type of ['keydown', 'keypress', 'keyup'] as const) {
      const n = type === 'keypress' ? k.charCodeAt(0) : k.toUpperCase().charCodeAt(0);
      (doc.activeElement ?? doc.body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: 'Key' + k.toUpperCase(), keyCode: n, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
    }
  });
}
const seen = (): boolean => !w.gmail.doc.documentElement.hasAttribute(PLACING) && menusOf(w.gmail.doc).some((m) => m.style.display !== 'none' && m.style.visibility !== 'hidden');
/** Until its menu is up, or words are, ms. */
function comes(most = 9000): number {
  for (let ms = 0; ms <= most; ms++) {
    if (seen() || said.length) return ms;
    w.sched.advance(1);
  }
  return Infinity;
}

describe('b on mail that z has just brought back', () => {
  it.each([['ez'], ['eezz'], ['ezez']])('%s: its menu comes, for that mail, and no words', (keys) => {
    for (const labels of [[], ['A']])
      for (const gap of [40, 450])
        for (const wait of [40, 250, 700]) {
          up(labels, 1);
          for (const k of 'jjj') key(k), w.sched.advance(40);
          for (const k of keys) key(k), w.sched.advance(k === keys.at(-1) ? 0 : gap);
          w.sched.advance(wait);
          const on = w.app.core.view.cursor!;
          key('b');
          const ms = comes();
          expect([ms < 5000, said, w.gmail.ticks()], `${labels}, ${gap}ms apart, ${wait}ms after`).toEqual([true, [], [on]]);
          w.dispose();
        }
    up([], 1);
  });

  it('two archived and brought back after a rest on the first, and b before Gmail was told of the last z: its menu comes, and no words', () => {
    for (const labels of [[], ['A']])
      for (const wait of [0, 250]) {
        up(labels, 1);
        for (const k of 'jjj') key(k), w.sched.advance(40);
        w.sched.advance(600);
        for (const k of 'eez') key(k), w.sched.advance(450);
        key('z');
        w.sched.advance(wait);
        const on = w.app.core.view.cursor!;
        key('b');
        const ms = comes();
        expect([ms < 5000, said, w.gmail.ticks()], `${labels}, ${wait}ms after`).toEqual([true, [], [on]]);
        w.dispose();
      }
    up([], 1);
  });

  it('brought back by Gmail\'s own Undo it is there as soon as its row is: Gmail is not sent anywhere for it', () => {
    for (const seed of [1, 2, 3])
      for (const wait of [0, 20, 60, 120]) {
        up([], seed);
        for (const k of 'jjj') key(k), w.sched.advance(40);
        key('e');
        w.sched.advance(900);
        key('z');
        w.sched.advance(wait);
        went.clear();
        key('b');
        expect([comes() < 1000, said, [...went]], `seed ${seed}, ${wait}ms after`).toEqual([true, [], []]);
        w.dispose();
      }
    up([], 1);
  });
});
