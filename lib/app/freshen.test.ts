/**
 * When the inbox is brought up to date (app.ts): every two minutes, when the
 * unread number in the title moves, and when the user is back at the tab. But
 * not under their hands: Gmail is busy for a second or two with it, and a
 * key is late meanwhile (live 2026-12-30).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { QUIET_MS } from '../engine/quiet';
import { appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { FRESHEN_EVERY_MS, FRESHEN_GAP_MS } from './app';

const m = (n: number, more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, [], { unread: false, ...more });

let world: AppWorld | null = null;
afterEach(() => {
  world?.dispose();
  world = null;
});

/** The app at rest, some time before its two minutes are over. */
function start() {
  const w = (world = appWorld([m(3), m(2), m(1)], { quirks: { bySelf: 0 } }));
  w.gmail.titles = true;
  w.sched.advance(10_000 + FRESHEN_GAP_MS * 2);
  const before = w.gmail.presses;
  return {
    w,
    /** How often Gmail's Refresh was pressed since then. */
    rounds: (): number => w.gmail.presses - before,
    /** The user goes up and down the list for so long, a key every half second. */
    moves(ms: number) {
      const { doc } = w.gmail;
      for (let t = 0; t < ms; t += 500) {
        doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: t % 1000 ? 'k' : 'j', bubbles: true, cancelable: true }) as unknown as Event);
        w.sched.advance(500);
      }
    },
  };
}

describe('the inbox is brought up to date', () => {
  it('every two minutes, in a tab left alone', () => {
    const s = start();
    s.w.sched.advance(FRESHEN_EVERY_MS * 2);
    expect(s.rounds()).toBe(2);
  });

  it('not while keys are pressed, and once as soon as they pause', () => {
    const s = start();
    s.moves(FRESHEN_EVERY_MS * 2);
    expect(s.rounds()).toBe(0);
    s.w.sched.advance(QUIET_MS);
    expect(s.rounds()).toBe(1);
    s.w.sched.advance(FRESHEN_GAP_MS * 2);
    expect(s.rounds()).toBe(1);
  });

  it('not in the moment the user is back at the window, but when they have looked for a moment', () => {
    const s = start();
    s.w.wake();
    s.w.sched.advance(QUIET_MS - 100);
    expect(s.rounds()).toBe(0);
    s.w.sched.advance(100);
    expect(s.rounds()).toBe(1);
  });

  it('at once in a tab that is turned to again, where Gmail is at its inbox already, and not again under the keys', () => {
    const s = start();
    s.w.sight(false);
    s.w.sched.advance(FRESHEN_GAP_MS);
    const before = s.rounds();
    s.w.sight(true);
    s.w.sched.advance(100);
    expect(s.rounds()).toBe(before + 1);
    s.moves(FRESHEN_GAP_MS * 2);
    expect(s.rounds()).toBe(before + 1);
  });

  it('and with new mail that Gmail counts meanwhile, once the keys pause', () => {
    const s = start();
    s.w.gmail.arrive(m(4, { unread: true }));
    s.w.gmail.retitle('Inbox (1) - someone@example.com - Gmail');
    s.moves(5_000);
    expect(s.rounds()).toBe(0);
    s.w.sched.advance(QUIET_MS + 3_000);
    expect([s.rounds(), s.w.app.core.rows()[0]]).toEqual([1, 'thread-f:4']);
  });
});
