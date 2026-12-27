/**
 * Our rows are drawn at another height than they were read at: who hears of
 * it, and of what nobody does. (What our list makes of it is in
 * lib/screen/screen.test.ts, and in a real browser in e2e/v2-row-heights.mjs.)
 */
import { Window } from 'happy-dom';
import { expect, it } from 'vitest';
import { NEAR, SIZED, sizeRows, type Frame } from './copy';
import { watchHigh } from './rowHigh';

function up() {
  const document = new Window().document as unknown as Document;
  document.body.innerHTML = '<div><table><tbody></tbody></table></div>';
  const root = document.querySelector('div')!;
  const body = document.querySelector('tbody')!;
  const frame: Frame = { root, scroller: root, body, narrower: null, cards: null };
  const high = [40, 40, 40, 40];
  for (const [i] of high.entries()) {
    const row = body.appendChild(document.createElement('tr'));
    // (One that is not drawn is as high as it was told.)
    row.getBoundingClientRect = () => ({ height: row.hasAttribute(NEAR) || !root.classList.contains(SIZED) ? high[i] : 40 }) as DOMRect;
    row.toggleAttribute(NEAR, i < 3);
  }
  let look = () => {};
  let stopped = false;
  const heard: number[] = [];
  const stop = watchHigh(frame, { sizes: (els, fn) => (expect(els).toEqual([body]), (look = fn), () => void (stopped = true)) }, (was) => heard.push(was));
  return { frame, heard, stop, stopped: () => stopped, look: (...now: number[]) => (now.forEach((h, i) => (high[i] = h)), look(), heard.splice(0)) };
}

it('is told how high the rows were, once the drawn ones have another height, and not for a list that got longer', () => {
  const s = up();
  // (No height was read yet: every row is drawn, and there is nothing to be behind of.)
  expect(s.look(28, 28, 28)).toEqual([]);
  s.look(40, 40, 40);
  sizeRows(s.frame);
  expect(s.look()).toEqual([]);
  expect(s.look(28, 28, 28)).toEqual([40]);
  sizeRows(s.frame);
  expect(s.look()).toEqual([]);
  // Another zoom rounds it otherwise.
  expect(s.look(28.1, 28.1, 28.1)).toEqual([28]);
  s.stop();
  expect(s.stopped()).toBe(true);
});

it('does not go by one row that is another by itself, nor by rows that are not on show', () => {
  const s = up();
  sizeRows(s.frame);
  expect(s.look(80, 40, 40)).toEqual([]);
  expect(s.look(40, 40, 62)).toEqual([]);
  expect(s.look(0, 0, 0)).toEqual([]);
});
