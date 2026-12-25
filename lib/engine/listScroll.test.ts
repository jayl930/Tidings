/**
 * Our list scrolls after the cursor as the user goes from row to row by the
 * keys: where to, and how. (Which keys do: lib/screen/screen.test.ts, "what is
 * on show"; in a browser: e2e/v2-read-next.mjs.)
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { Sched } from '../sim/sched';
import type { Frame } from './copy';
import { FIRST } from './places';
import { ListScroll } from './listScroll';

const SIGHT = 400;
const HIGH = 40;

/** A list of `n` rows, ten of them in sight. */
function list(n: number, less = false) {
  const win = new Window();
  const doc = win.document as unknown as Document;
  (win as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: less && q === '(prefers-reduced-motion: reduce)' });
  const sched = new Sched();
  const scroller = doc.createElement('div');
  const table = doc.createElement('table');
  const body = doc.createElement('tbody');
  table.append(body);
  scroller.append(table);
  doc.body.append(scroller);
  let top = 0;
  const box = (at: number, high: number) => ({ top: at, bottom: at + high, height: high, left: 0, right: 100, width: 100 }) as DOMRect;
  const rows = Array.from({ length: n }, (_, i) => {
    const row = doc.createElement('tr');
    row.getBoundingClientRect = () => box(100 + i * HIGH - top, HIGH);
    body.append(row);
    return row;
  });
  scroller.getBoundingClientRect = () => box(100, SIGHT);
  Object.defineProperty(scroller, 'clientHeight', { get: () => SIGHT });
  // (The browser keeps it in range, and rounds it a little.)
  Object.defineProperty(scroller, 'scrollTop', { get: () => top, set: (v: number) => (top = Math.max(0, Math.min(n * HIGH - SIGHT, Math.round(v * 4) / 4))) });
  const env = {
    now: () => sched.now,
    frame: (fn: (at: number) => void) => {
      let on = true;
      sched.after(16, () => on && fn(sched.now));
      return () => void (on = false);
    },
  };
  const frame = { root: scroller, scroller, body, narrower: null, cards: null } as Frame;
  return { doc, win, rows, sched, scroller, scroll: new ListScroll(frame, env), at: () => top };
}

describe('our list, as the cursor goes from row to row', () => {
  it('stays where it is while the row is in sight as a whole', () => {
    const s = list(40);
    for (const i of [0, 4, 9]) s.scroll.follow(s.rows[i]!);
    s.sched.advance(400);
    expect(s.at()).toBe(0);
  });

  it('brings a row that is not to the middle, in 0.2s, slower towards the end', () => {
    const s = list(40);
    s.scroll.follow(s.rows[10]!);
    // Nothing of the way is gone before a frame was painted.
    expect(s.at()).toBe(0);
    const seen: number[] = [];
    for (let ms = 16; ms <= 240; ms += 16) {
      s.sched.advance(16);
      seen.push(s.at());
    }
    const way = 10 * HIGH - (SIGHT - HIGH) / 2;
    expect(seen).toEqual(seen.map((_, i) => Math.round(way * (1 - (1 - Math.min(1, ((i + 1) * 16) / 200)) ** 3) * 4) / 4));
    expect(s.at()).toBe(220);
  });

  it('goes no further than its ends', () => {
    const s = list(40);
    s.scroll.follow(s.rows[38]!);
    s.sched.advance(300);
    expect(s.at()).toBe(40 * HIGH - SIGHT);
    s.scroll.follow(s.rows[1]!);
    s.sched.advance(300);
    expect(s.at()).toBe(0);
  });

  it('is there at once where that is a row and a half away or less, and for whoever asked for less motion', () => {
    const s = list(11);
    s.scroll.follow(s.rows[10]!);
    expect(s.at()).toBe(HIGH);
    const l = list(40, true);
    l.scroll.follow(l.rows[10]!);
    expect(l.at()).toBe(220);
  });

  it('a step on the way goes by where the list is going: a row in sight there changes nothing, another one sets it off from where it shows', () => {
    const s = list(60);
    s.scroll.follow(s.rows[10]!);
    s.sched.advance(48);
    const mid = s.at();
    // Not in sight yet, and in sight where the list is going.
    s.scroll.follow(s.rows[11]!);
    expect(s.at()).toBe(mid);
    s.sched.advance(160);
    expect(s.at()).toBe(220);
    s.scroll.follow(s.rows[15]!);
    s.sched.advance(32);
    const from = s.at();
    expect(from > 220 && from < 420).toBe(true);
    s.scroll.follow(s.rows[30]!);
    expect(s.at()).toBe(from);
    s.sched.advance(300);
    expect(s.at()).toBe(30 * HIGH - 180);
  });

  it.each(['wheel', 'pointerdown'])('%s stops it where it is, wherever that happens', (type) => {
    const s = list(40);
    s.scroll.follow(s.rows[10]!);
    s.sched.advance(64);
    const at = s.at();
    s.doc.body.dispatchEvent(new s.win.Event(type, { bubbles: true }) as unknown as Event);
    s.sched.advance(400);
    expect([at > 0, s.at()]).toEqual([true, at]);
  });

  it('whoever else scrolls the list has the last word', () => {
    const s = list(40);
    s.scroll.follow(s.rows[10]!);
    s.sched.advance(32);
    s.scroller.scrollTop = 600;
    s.sched.advance(400);
    expect(s.at()).toBe(600);
    // The next step begins there.
    s.scroll.follow(s.rows[16]!);
    s.sched.advance(300);
    expect(s.at()).toBe(600);
  });

  it("a card's first row in sight has its heading brought into sight as well, at once", () => {
    const s = list(40);
    s.scroller.scrollTop = 200;
    s.rows[5]!.setAttribute(FIRST, 'next');
    s.scroll.follow(s.rows[5]!);
    expect(s.at()).toBe(200 - 44);
  });
});
