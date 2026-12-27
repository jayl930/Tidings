/**
 * What an earlier tab left to be done to mail that is not in the inbox, in a
 * tab that was opened on an email: Gmail draws the chips in the heads of its
 * emails late there, and they alone tell where such mail is (lib/engine/peek.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, Op, ThreadId } from '../core/types';
import { owedIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { CHIPS_MS } from '../engine/peek';
import { mail } from '../sim/world';
import { OWED_KEY } from './owedNotes';

const t = (n: number): ThreadId => 'thread-f:' + n;
const legacy = (n: number): string => n.toString(16);
const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** A tab opened on email 6, or `at` this address. Email 4 (or these) is like this, and this was left to be done to it. */
function opened(four: Partial<Facts>, op: Op, those = [4], at = 'inbox/' + gmailLongId(t(6))): AppWorld {
  const mails = [6, 5, 4, 3].map((n) => ({ ...mail(t(n)), ...(those.includes(n) ? { inbox: false, ...four } : {}) }));
  const stored = { [`${OWED_KEY}:u0`]: JSON.stringify(those.map((n) => ({ id: t(n), msg: legacy(n), op, unread: true }))) };
  const w = appWorld(mails, { split: true, quirks: { bySelf: 0 }, at, stored });
  worlds.push(w);
  return w;
}
/** The same, and that email is left for the list `ms` after. */
function tab(four: Partial<Facts>, op: Op, ms: number): AppWorld {
  const w = opened(four, op);
  w.sched.advance(ms);
  w.app.core.close();
  return w;
}
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => f.id.slice(9)).join(' ');
/** All that is told of it once everything is at rest. */
const end = (w: AppWorld): unknown[] => {
  w.sched.advance(40_000);
  const { trash, unread } = w.gmail.box.get(t(4))!;
  return [inbox(w), !!trash, unread, owedIn(w.gmail.doc.defaultView!.localStorage).length];
};
const TIMES = [500, 1500, 2000, 2500, 3000, 4000, 6000];

describe('a conversation looked at while Gmail has not drawn its chips yet', () => {
  it('taken back out of Trash, it is brought back', () => {
    for (const ms of TIMES) expect([ms, ...end(tab({ trash: true }, { type: 'inbox', from: 'trash' }, ms))]).toEqual([ms, '6 5 4 3', false, true, 0]);
  });

  it('brought back to the inbox here, and deleted elsewhere since, it stays in Trash', () => {
    for (const ms of TIMES) expect([ms, ...end(tab({ trash: true }, { type: 'inbox', from: 'archive' }, ms)).slice(0, 2)]).toEqual([ms, '6 5 3', true]);
  });

  it('with no chip at all it is waited for once in a tab at the most: at the next one it is believed at once', () => {
    // (No email is up as the tab is opened: whoever has one up for some seconds has seen Gmail draw chips.)
    const w = opened({}, { type: 'inbox', from: 'archive' }, [4, 3], 'inbox');
    const up = [0, 0];
    const waits = (): boolean => [4, 3].some((n) => !w.gmail.box.get(t(n))!.inbox);
    for (let ms = 0; ms < 40_000 && waits(); ms += 20) {
      w.sched.advance(20);
      [4, 3].forEach((n, i) => w.gmail.visited === t(n) && (up[i]! += 20));
    }
    expect(waits()).toBe(false);
    const [next, first] = up.sort((a, b) => a - b) as [number, number];
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(CHIPS_MS / 2);
    expect(first).toBeGreaterThan(CHIPS_MS / 2);
    expect(first).toBeLessThan(CHIPS_MS + 1_500);
  });

  it('brought back to the inbox, and with no chip at all, it is there', () => {
    for (const ms of TIMES) expect([ms, ...end(tab({}, { type: 'inbox', from: 'archive' }, ms))]).toEqual([ms, '6 5 4 3', false, true, 0]);
  });
});
