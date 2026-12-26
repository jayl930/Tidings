/**
 * Five quick steps, 60ms apart, from an email that is up onto five that are
 * new to the tab, with the times real Gmail takes (live round 23: B2 and E1 of
 * the report): when each address was written, and when the last email was up.
 * And what each order of asking for them would give.
 *
 * Nothing is decided by this: it says where the time goes. With
 * TIDINGS_SAY=1 it says all of it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { QUICK_MS } from '../screen/reading';
import { mail } from '../sim/world';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** In the middle of what was measured: one that is new by itself, and so much later than the one Gmail was at. */
const [NEW, ON] = [550, 400];
const STEP = 60;
const say = (line: string): void => void (process.env.TIDINGS_SAY && console.log(line));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function reading(unread: boolean): AppWorld {
  const mails: Facts[] = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), [], { unread }));
  const w = appWorld(mails, { split: true, quirks: { bySelf: 0 } });
  worlds.push(w);
  Object.assign(w.gmail, { newAfter: [NEW, NEW], allAfter: [250, 250], onAfter: [ON, ON], againAfter: 125 });
  w.sched.advance(10_000);
  w.app.core.open(t(9));
  w.sched.advance(5000);
  expect(w.gmail.opened).toBe(t(9));
  return w;
}

/** `at`: what is done when, ms after the first key. Which address was written when, and when the last email was up, ms after the last key. */
function run(w: AppWorld, at: readonly [ms: number, () => void][]): { wrote: string; last: number } {
  const wrote: string[] = [];
  const end = STEP * 4;
  const todo = [...at];
  let now = w.gmail.address;
  for (let ms = 0; ms < 6000; ms++) {
    while (todo[0] && todo[0][0] <= ms) todo.shift()![1]();
    w.sched.advance(1);
    if (w.gmail.address !== now) {
      now = w.gmail.address;
      wrote.push(`${[9, 8, 7, 6, 5, 4].find((n) => now.endsWith(gmailLongId(t(n)))) ?? now} at ${ms}`);
    }
    if (w.gmail.opened === t(4)) return { wrote: wrote.join(', '), last: ms - end };
  }
  throw new Error('the last one never came: ' + wrote.join(', '));
}
const key = (w: AppWorld): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: 'j', code: 'KeyJ', bubbles: true, cancelable: true }) as unknown as Event);
};
/** By the address alone, whatever our code would do: the step of this one is written at so many ms. */
const goes = (w: AppWorld, n: number) => (): void => w.gmail.env.go('inbox/' + gmailLongId(t(n)), false);

describe('five quick steps onto emails that are new to the tab', () => {
  it.each([
    ['nobody has read', true],
    ['are read already', false],
  ])('that %s: the last one is there as soon as the first is loaded, and it after that', (what, unread) => {
    const w = reading(unread);
    const { wrote, last } = run(w, [0, 1, 2, 3, 4].map((i) => [i * STEP, () => key(w)]));
    say(`as it is, ${what}: ${wrote}; the last one ${last} ms after the last key`);
    // (Of unread ones the first and the last, once the keys have rested. Of the others each.)
    expect(wrote.split(', ').map((x) => x.split(' ')[0])).toEqual(unread ? ['8', '4'] : ['8', '7', '6', '5', '4']);
    expect(last).toBeGreaterThan(NEW + ON - STEP * 4 - 10);
    expect(last).toBeLessThan(NEW + ON - STEP * 4 + 120);
  });

  it('what each order would give', () => {
    const last = STEP * 4;
    const orders: [string, (w: AppWorld) => [number, () => void][]][] = [
      ['every one at once', (w) => [8, 7, 6, 5, 4].map((n, i) => [i * STEP, goes(w, n)])],
      ['the first, and the last at its key', (w) => [[0, goes(w, 8)], [last, goes(w, 4)]]],
      ['the first, and the last once the keys rest', (w) => [[0, goes(w, 8)], [last + QUICK_MS, goes(w, 4)]]],
      ['none but the last, at its key', (w) => [[last, goes(w, 4)]]],
      ['none but the last, once the keys rest', (w) => [[last + QUICK_MS, goes(w, 4)]]],
    ];
    const took = orders.map(([what, at]) => {
      const w = reading(false);
      const { wrote, last } = run(w, at(w));
      say(`${what}: ${wrote}; the last one ${last} ms after the last key`);
      return last;
    });
    // (Within some ms: Gmail hears of an address a moment after it was written.)
    const near = [NEW + ON - last, NEW + ON - last, NEW + ON - last, NEW, NEW + QUICK_MS];
    expect(took.map((ms, i) => Math.abs(ms - near[i]!) <= 15)).toEqual(near.map(() => true));
  });
});
