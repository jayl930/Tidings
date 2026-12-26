/**
 * A star that comes off where the user has several kinds of star in use
 * (act/turns.ts), against the page made for tests with each of its habits:
 * Gmail's key goes on to the next kind and after the last one to none, or
 * round and round for a star that changed a moment ago, or takes any star off
 * at once. With the core in it, for some of it is the core's to wait for.
 */
import { describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { KINDS, REST_MS } from './act/turns';

const t = (n: number): ThreadId => 'thread-f:' + n;
const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.slice(9)).join(' ');
const box = (n: number, more: Partial<Facts> = {}): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), [], more));

type Way = PageWorld['gmail']['sKey'];

/** The core, the runner and the engine on the page, at rest, with Gmail's keys turned on. `s`: how often the engine has pressed that key. */
function world(mails: readonly Facts[], sKey: Way, kinds: number, o: Parameters<typeof pageStarted>[1] = {}) {
  const w = pageStarted(mails, o);
  Object.assign(w.gmail, { keys: true, kinds, sKey });
  let s = 0;
  w.gmail.doc.addEventListener('keydown', (e) => void (e.key === 's' && s++));
  const from = w.calls.length;
  return Object.assign(w, {
    s: () => s,
    starred: () => nums(w.gmail.order.filter((id) => w.gmail.box.get(id)!.starred)),
    asked: () => w.calls.slice(from).map((c) => c.type),
    /** Time passes until this holds. How long it took. */
    until(is: () => boolean, limit = 90_000): number {
      const at = w.sched.now;
      while (!is()) {
        if (w.sched.now - at > limit) throw new Error('it never came to that');
        w.sched.advance(1);
      }
      return w.sched.now - at;
    },
  });
}

const ON = { type: 'star', on: true } as const;
const OFF = { type: 'star', on: false } as const;

describe('a star where several kinds are in use', () => {
  it("comes off whatever kind it is and whatever Gmail makes of its key: the key is pressed once more as soon as another kind is seen, and never once too often. No trip is made for it", () => {
    for (const [kinds, sKey, yellow, blue] of [
      [2, 'round', 2, 1],
      [3, 'round', 3, 2],
      [KINDS, 'round', 12, 11],
      [3, 'soon', 1, 1],
      [3, 'off', 1, 1],
    ] as const) {
      for (const kind of [null, 'blue-star']) {
        for (let seed = 1; seed <= 6; seed++) {
          const at = `${sKey} of ${kinds}, ${kind}, seed ${seed}`;
          const w = world(box(4, { starred: true, star: kind }), sKey, kinds, { seed });
          w.core.point(t(3));
          const c = w.core.act(OFF)!;
          const presses = kind ? blue : yellow;
          // (0.05 to 0.3s for each to show.)
          expect(w.until(() => c.state === 'done'), at).toBeLessThan(150 + presses * 310);
          expect([w.s(), w.starred(), w.asked()], at).toEqual([presses, '4 2 1', ['act']]);
          w.sched.drain();
          expect([w.s(), w.starred(), w.core.facts(t(3))!.starred, w.core.failures(), w.gmail.ticks(), w.gmail.outOfSight], at).toEqual([presses, '4 2 1', false, [], [], []]);
          w.dispose();
        }
      }
    }
  });

  it('where Gmail does not take the next key the star is not clicked, for that would bring one more kind: it is given up there, and comes off at the second try', () => {
    const w = world(box(4, { starred: true }), 'round', 2);
    let clicks = 0;
    w.gmail.doc.addEventListener('click', (e) => void ((e.target as Element).closest('td.apU') && clicks++));
    w.core.point(t(3));
    const c = w.core.act(OFF)!;
    w.until(() => w.s() === 1);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    w.until(() => c.state === 'checking', 3_000);
    expect([w.s(), clicks, w.gmail.box.get(t(3))!.star]).toEqual([2, 0, 'blue-star']);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 0 };
    w.sched.drain();
    expect([w.s(), clicks, w.starred(), c.state, w.core.failures()]).toEqual([3, 0, '4 2 1', 'done', []]);
    w.dispose();
  });

  it('nor is it where the key has gone on to the first kind, which is the one that a click takes off where it is the only one', () => {
    const w = world(box(4, { starred: true, star: 'red-bang' }), 'soon', 3);
    // (It changed a moment ago, whenever that is looked at: the last kind is followed by the first.)
    (w.gmail as unknown as { starAt: Map<ThreadId, number> }).starAt.get = () => Infinity;
    let clicks = 0;
    w.gmail.doc.addEventListener('click', (e) => void ((e.target as Element).closest('td.apU') && clicks++));
    w.core.point(t(3));
    const c = w.core.act(OFF)!;
    w.until(() => w.s() === 1);
    w.gmail.quirks = { ...w.gmail.quirks, dropped: 1 };
    w.until(() => c.state === 'checking', 3_000);
    expect([w.s(), clicks, w.gmail.box.get(t(3))!.star ?? null]).toEqual([2, 0, null]);
    w.dispose();
  });

  it('comes off several rows, each with another kind of star, one after the other', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const kinds = [null, 'blue-star', 'red-bang'];
      const w = world(box(4, { starred: true }).map((f, i) => ({ ...f, star: kinds[i % 3]! })), 'round', 3, { seed });
      w.core.pickOnly([t(4), t(3), t(2)]);
      const c = w.core.act(OFF)!;
      w.until(() => c.state === 'done', 5_000);
      expect([w.s(), w.starred(), w.asked()], `seed ${seed}`).toEqual([6, '1', ['act']]);
      w.sched.drain();
      expect([w.s(), w.starred(), w.core.failures(), w.gmail.ticks()], `seed ${seed}`).toEqual([6, '1', [], []]);
      w.dispose();
    }
  });

  it('comes off in the reader in the very step of the key, whatever kind it is', () => {
    for (const [kinds, sKey, presses] of [[2, 'round', 2], [3, 'round', 3], [3, 'soon', 1], [3, 'off', 1]] as const) {
      const w = world(box(4, { starred: true }), sKey, kinds);
      w.core.open(t(3));
      w.sched.drain();
      const c = w.core.act(OFF)!;
      w.sched.advance(2);
      expect([c.state, w.s(), w.starred(), w.gmail.opened], sKey).toEqual(['done', presses, '4 2 1', t(3)]);
      w.sched.drain();
      expect([w.s(), w.starred(), w.gmail.opened, w.gmail.homeRow(t(3))!.querySelector('.T-KT')!.className]).toEqual([presses, '4 2 1', t(3), 'aXw T-KT']);
      w.dispose();
    }
  });

  it('of several messages in the reader the one the key is about loses its star, also where it had none; where others have one the row is next', () => {
    const w = world(box(4, { starred: true }), 'round', 3);
    w.gmail.messages.set(t(3), [false, false, true]);
    w.core.open(t(3));
    w.sched.drain();
    const c = w.core.act(OFF)!;
    w.sched.advance(2);
    expect([c.state, w.s(), w.starred()]).toEqual(['done', 3, '4 2 1']);
    w.dispose();
    const b = world(box(4, { starred: true }), 'round', 3);
    b.gmail.messages.set(t(3), [true, false, false]);
    b.core.open(t(3));
    b.sched.drain();
    let clicks = 0;
    b.gmail.doc.addEventListener('click', (e) => void ((e.target as Element).closest('.T-KT') && clicks++));
    b.core.act(OFF);
    b.sched.advance(500);
    expect(clicks).toBe(0);
    // (None, yellow, blue, red, none again.) The first one still has its star, and is not clicked: that would bring the next kind.
    expect([b.s(), b.gmail.messages.get(t(3))]).toEqual([4, [true, false, false]]);
    b.core.close();
    b.sched.drain();
    expect([b.starred(), b.core.failures()]).toEqual(['4 2 1', []]);
    b.dispose();
  });

  it('put on a moment ago, where Gmail then goes round and round: the star is left alone for a while and comes off after that. Our list says so all along, and nothing the user does waits for it', () => {
    for (const reading of [false, true]) {
      for (let seed = 1; seed <= 6; seed++) {
        const at = `${reading ? 'reading' : 'list'}, seed ${seed}`;
        const w = world(box(6), 'soon', 3, { seed });
        w.core.point(t(3));
        if (reading) w.core.open(t(3));
        w.sched.advance(1_000);
        w.core.act(ON);
        w.sched.advance(1_000);
        const c = w.core.act(OFF)!;
        const from = w.sched.now;
        // All the way round.
        w.until(() => w.s() >= (reading ? 4 : 3) && c.state === 'queued', 2_500);
        expect([w.starred(), w.core.facts(t(3))!.starred], at).toEqual(['3', false]);
        // Another change, and an email: at once.
        if (!reading) {
          const e = w.core.actOn([t(5)], { type: 'archive' })!;
          expect(w.until(() => e.state === 'done'), at).toBeLessThan(500);
        }
        w.core.open(t(2));
        // (Gmail is sent there. How long it takes over an email is its own affair: 1.5s for the first one.)
        expect(w.until(() => w.gmail.address === 'inbox/' + gmailLongId(t(2))), at).toBeLessThan(5);
        w.until(() => w.gmail.opened === t(2));
        w.core.close();
        w.until(() => c.state === 'done');
        expect(w.sched.now - from, at).toBeLessThan(REST_MS + 2_500);
        w.sched.drain();
        expect([w.s(), w.starred(), w.core.facts(t(3))!.starred, w.core.failures()], at).toEqual([reading ? 5 : 4, '', false, []]);
        expect(w.asked().filter((x) => x === 'read'), at).toEqual([]);
        w.dispose();
      }
    }
  });

  it('and taken back while it rests: the star stays, and no key is pressed any more', () => {
    const w = world(box(4), 'soon', 3);
    w.core.point(t(3));
    w.core.act(ON);
    w.sched.advance(1_000);
    const c = w.core.act(OFF)!;
    w.until(() => w.s() === 3 && c.state === 'queued', 2_500);
    w.core.undo();
    w.sched.drain();
    expect([w.s(), w.starred(), w.core.facts(t(3))!.starred, w.core.failures()]).toEqual([3, '3', true, []]);
    w.dispose();
  });

  it('that never comes to none is given up after a few rests, and the user is told', () => {
    const w = world(box(4, { starred: true }), 'round', 3);
    // (A Gmail that goes round and round for ever, however long the star was left alone.)
    Object.defineProperty(w.gmail, 'sKey', { get: () => 'soon' });
    (w.gmail as unknown as { starAt: Map<ThreadId, number> }).starAt.get = () => Infinity;
    w.core.point(t(3));
    const c = w.core.act(OFF)!;
    expect(w.until(() => c.state === 'failed')).toBeGreaterThan(2 * REST_MS);
    w.sched.drain();
    expect([w.starred(), w.core.facts(t(3))!.starred, w.core.failures().length]).toEqual(['4 3 2 1', true, 1]);
    w.dispose();
  });
});
