/**
 * The motion of our list, reckoned without a page: which rows move from
 * where to where, and what a second change makes of a motion under way.
 * Time is the model's clock.
 */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { spotsOf, type Cards } from '../engine/places';
import { Sched } from '../sim/sched';
import { ASIDE, leftOrBack, MOST, Motion, NO_FRAME_MS, shown, type Act, type Clock } from './motion';

const t = (n: number): ThreadId => 'thread-f:' + n;
const ids = (...ns: number[]): ThreadId[] => ns.map(t);
/** The rows n, n-1 … 1. */
const box = (n: number): ThreadId[] => Array.from({ length: n }, (_, i) => t(n - i));
const FRAME = 16;

/** The rows in cards: the first has those down to number `from[0]`, the next those down to `from[1]`, and so on. A card without a row is none. */
const cut = (...from: number[]) => (rows: ThreadId[]): Cards =>
  from
    .map((low, i) => ({ id: String(i + 1), name: '', rows: rows.filter((id) => Number(id.slice(9)) >= low && Number(id.slice(9)) < (from[i - 1] ?? Infinity)).length }))
    .filter((c) => c.rows);

/** A list of ours with its rows counted, no page behind it: `frames` off, nothing is ever painted. `cards`: how its rows are cut into cards. */
function list(rows: ThreadId[], o: { high?: number; sight?: number; scroll?: number; frames?: boolean; cards?: (rows: ThreadId[]) => Cards } = {}) {
  const sched = new Sched();
  const high = o.high ?? 40;
  const sight = o.sight ?? 400;
  let scroll = o.scroll ?? 0;
  let ends = 0;
  const spots = (ids: ThreadId[]) => spotsOf(ids, o.cards?.(ids) ?? null, high);
  const long = (ids: ThreadId[]): number => ids.length * high + (o.cards?.(ids)?.length ?? 0) * 68;
  const after = (ms: number, fn: () => void): (() => void) => {
    let on = true;
    sched.after(ms, () => on && fn());
    return () => void (on = false);
  };
  const clock: Clock = {
    now: () => sched.now,
    after,
    frame: (fn) => (o.frames === false ? () => {} : after(FRAME, () => fn(sched.now))),
  };
  const motion = new Motion(clock, () => ends++);
  const find = (acts: Act[] | undefined, what: Act['what']): Act | undefined => acts?.find((a) => a.what === what);
  return {
    sched,
    motion,
    ends: () => ends,
    /** The list has these rows from now on. Scrolled as far as it still goes. */
    to(next: ThreadId[]): void {
      const was = scroll;
      const before = rows;
      scroll = Math.max(0, Math.min(scroll, long(next) - sight));
      rows = next;
      motion.change({ before: spots(before), after: spots(next), high, sight, was, scroll });
    },
    /** How far down the part in sight a row of the list shows now. */
    at(n: number): number {
      const a = find(motion.rows.get(t(n))?.acts, 'down');
      return spots(rows).get(t(n))!.at - scroll + (a ? shown(a, sched.now) : 0);
    },
    /** Where a row that is leaving shows: down, aside, and how much of it. */
    gone(n: number): number[] | null {
      const l = motion.leaving.get(t(n));
      if (!l) return null;
      const v = (what: Act['what'], none: number): number => (find(l.acts, what) ? shown(find(l.acts, what)!, sched.now) : none);
      return [l.top - scroll + v('down', 0), v('aside', 0), v('seen', 1)];
    },
    /** Where a row of the list shows, down the part in sight and aside, and how much of it. */
    shows(n: number): number[] {
      const acts = motion.rows.get(t(n))?.acts;
      const v = (what: Act['what'], none: number): number => (find(acts, what) ? shown(find(acts, what)!, sched.now) : none);
      return [spots(rows).get(t(n))!.at - scroll + v('down', 0), v('aside', 0), v('seen', 1)];
    },
    /** What a row does, as [what, from, to, how long, after how long]. */
    acts: (n: number) => (motion.rows.get(t(n)) ?? motion.leaving.get(t(n)))?.acts.map((a) => [a.what, a.from, a.to, a.ms, a.delay, a.curve]),
    moving: (): number[] => [...motion.rows.keys()].map((id) => Number(id.replace('thread-f:', ''))),
    /** What a part of a card does, by its name among the rows. */
    part: (name: string) => (motion.rows.get(name) ?? motion.leaving.get(name))?.acts,
    /** Where a part of a card that is in our list shows now, down the part in sight. */
    edge(name: string): number {
      const a = find(motion.rows.get(name)?.acts, 'down');
      return spots(rows).get(name)!.at - scroll + (a ? shown(a, sched.now) : 0);
    },
  };
}

const GLIDE = 'cubic-bezier(.2,0,0,1)';
/** How far cubic-bezier(.3,0,.8,.15) has come after half its time. */
const ASIDE_HALF = 0.1540;

describe('what moves', () => {
  it('is a list that a few rows left, or came back to, and nothing else', () => {
    const none = new Set<ThreadId>();
    expect(leftOrBack(box(5), ids(5, 3, 2, 1), none)).toEqual({ out: ids(4), back: [] });
    expect(leftOrBack(box(3), ids(3, 2), none)).toEqual({ out: ids(1), back: [] });
    expect(leftOrBack(ids(3, 1), box(3), new Set(ids(2)))).toEqual({ out: [], back: ids(2) });
    // One left as another came back.
    expect(leftOrBack(ids(4, 3, 1), ids(4, 2, 1), new Set(ids(2)))).toEqual({ out: ids(3), back: ids(2) });
    // The first drawing, nothing changed, new mail, another order.
    expect(leftOrBack([], box(3), new Set(box(3)))).toBeNull();
    expect(leftOrBack(box(3), box(3), none)).toBeNull();
    expect(leftOrBack(box(3), box(4), none)).toBeNull();
    expect(leftOrBack(box(3), ids(2, 3, 1), none)).toBeNull();
    expect(leftOrBack(box(4), ids(2, 3, 1), none)).toBeNull();
  });

  it('is not a list that more rows than a few left at once, or came back to', () => {
    const all = box(20);
    expect(leftOrBack(all, all.slice(MOST), new Set())?.out.length).toBe(MOST);
    expect(leftOrBack(all, all.slice(MOST + 1), new Set())).toBeNull();
    expect(leftOrBack(all.slice(MOST), all, new Set(all))?.back.length).toBe(MOST);
    expect(leftOrBack(all.slice(MOST + 1), all, new Set(all))).toBeNull();
  });
});

describe.each([40, 80])('the motion of rows %ipx high', (high) => {
  it('one row out: it fades aside where it stood, and the rows below glide up over its place, setting off while it fades', () => {
    const l = list(box(8), { high });
    l.to(ids(8, 7, 5, 4, 3, 2, 1));
    expect(l.acts(6)).toEqual([
      ['seen', 1, 0, 160, 0, 'ease'],
      ['aside', 0, ASIDE, 240, 0, 'cubic-bezier(.3,0,.8,.15)'],
    ]);
    expect(l.gone(6)).toEqual([2 * high, 0, 1]);
    for (const n of [5, 4, 3, 2, 1]) expect(l.acts(n)).toEqual([['down', high, 0, 200, 50, GLIDE]]);
    // The rows above stay where they are.
    expect([l.acts(8), l.acts(7)]).toEqual([undefined, undefined]);
    // Nothing shows anywhere else than before until it is painted, and the wait counts from there.
    expect(l.at(5)).toBe(3 * high);
    l.sched.advance(FRAME + 50);
    expect(l.at(5)).toBe(3 * high);
    l.sched.advance(100);
    expect(l.at(5)).toBeLessThan(2.5 * high);
    expect(l.at(5)).toBeGreaterThan(2 * high);
    l.sched.advance(100);
    expect(l.at(5)).toBe(2 * high);
    l.sched.advance(100);
    expect([l.motion.idle, l.ends()]).toEqual([true, 1]);
    // Nothing is waited for any more.
    l.sched.drain();
    expect(l.ends()).toBe(1);
  });

  it('a row that leaves shows, at any moment, as the browser has it by then: half of the time is not half of the way', () => {
    const l = list(box(8), { high });
    l.to(ids(8, 7, 5, 4, 3, 2, 1));
    l.sched.advance(FRAME + 80);
    // (cubic-bezier(.25,.1,.25,1), which is ease, at half its time; then the other one.)
    expect(l.gone(6)![2]).toBeCloseTo(1 - 0.8024, 3);
    l.sched.advance(40);
    expect(l.gone(6)![1]).toBeCloseTo(ASIDE * ASIDE_HALF, 2);
  });

  it('a row back: the rows below make room at once, and it comes in from the side a little later', () => {
    const l = list(ids(5, 4, 2, 1), { high });
    l.to(box(5));
    expect(l.acts(3)).toEqual([
      ['seen', 0, 1, 240, 60, GLIDE],
      ['aside', ASIDE, 0, 240, 60, GLIDE],
    ]);
    for (const n of [2, 1]) expect(l.acts(n)).toEqual([['down', -high, 0, 200, 0, GLIDE]]);
    expect(l.acts(4)).toBeUndefined();
    l.sched.drain();
    expect(l.motion.idle).toBe(true);
  });
});

describe('the motion', () => {
  it('several rows out: each row that stays goes up by as many as left above it', () => {
    const l = list(box(8));
    l.to(ids(8, 6, 3, 2));
    expect(l.acts(6)![0]!.slice(0, 3)).toEqual(['down', 40, 0]);
    expect(l.acts(3)![0]!.slice(0, 3)).toEqual(['down', 120, 0]);
    expect([l.gone(7), l.gone(5), l.gone(4), l.gone(1)].map((g) => g![0])).toEqual([40, 120, 160, 280]);
    expect(l.acts(8)).toBeUndefined();
  });

  it('the last row out: it goes, and nothing else moves', () => {
    const l = list(box(4));
    l.to(ids(4, 3, 2));
    expect([l.moving(), l.gone(1)]).toEqual([[], [120, 0, 1]]);
    l.sched.drain();
    expect(l.motion.idle).toBe(true);
  });

  it('at the end of a list scrolled all the way down the rows above come down, for there is nothing left to come up', () => {
    const l = list(box(20), { scroll: 400 });
    l.to(box(20).filter((id) => id !== t(3)));
    // The two below stay where they are, the ones above come down a row, and the row leaves from its place.
    expect([l.acts(2), l.acts(1), l.at(1)]).toEqual([undefined, undefined, 360]);
    expect(l.acts(4)![0]!.slice(0, 3)).toEqual(['down', -40, 0]);
    expect([l.at(4), l.gone(3)![0]]).toEqual([240, 280]);
  });

  it('is had by the rows in sight and a few around them, however long the list is', () => {
    const l = list(box(500), { scroll: 4000 });
    // The first in sight is 400, the last 391.
    l.to(box(500).filter((id) => id !== t(398)));
    expect(l.moving()[0]).toBe(397);
    expect(l.moving().at(-1)).toBeGreaterThanOrEqual(387);
    expect(l.moving().at(-1)).toBeLessThanOrEqual(391);
    // A row that leaves far out of sight leaves nothing to see.
    l.sched.drain();
    l.to(box(500).filter((id) => id !== t(398) && id !== t(9)));
    expect(l.motion.idle).toBe(true);
  });

  it('has a row that glides out of sight for a row that came back in it all the way', () => {
    const l = list(box(40).slice(6));
    l.to(box(40));
    // The first row stood at the top and goes down by six, the tenth stood at the bottom.
    expect(l.moving()).toEqual(expect.arrayContaining([34, 25]));
  });

  it('is over also when nothing is ever painted', () => {
    const l = list(box(5), { frames: false });
    l.to(ids(5, 4, 2, 1));
    l.sched.advance(NO_FRAME_MS - 1);
    expect(l.at(2)).toBe(120);
    l.sched.advance(400);
    expect([l.motion.idle, l.at(2)]).toEqual([true, 80]);
  });

  it('stops when told to, with nothing to come after', () => {
    const l = list(box(5));
    l.to(ids(5, 4, 2, 1));
    l.sched.advance(100);
    l.motion.stop();
    expect([l.motion.idle, l.at(2)]).toEqual([true, 80]);
    l.sched.drain();
    expect(l.ends()).toBe(0);
  });
});

describe('a second change in the middle of a motion, at any moment', () => {
  /** Nothing below went back up or down on its way: how each row showed over time, from the second change on. */
  const watched = (l: ReturnType<typeof list>, rows: number[], way: 1 | -1): void => {
    const seen = rows.map((n) => l.at(n));
    for (let ms = 0; ms < 500; ms += 4) {
      l.sched.advance(4);
      rows.forEach((n, i) => {
        expect((l.at(n) - seen[i]!) * way, `row ${n}, ${ms}ms after`).toBeGreaterThanOrEqual(0);
        seen[i] = l.at(n);
      });
    }
    expect(l.motion.idle).toBe(true);
  };

  it('another row out: every row goes on up from where it shows, the first one goes on leaving, and all end at their place', () => {
    for (let gap = 0; gap <= 400; gap += 7) {
      const l = list(box(8));
      l.to(ids(8, 6, 5, 4, 3, 2, 1));
      l.sched.advance(gap);
      const was = [l.at(6), l.at(5), l.at(1)];
      const first = l.gone(7);
      l.to(ids(8, 5, 4, 3, 2, 1));
      // It leaves from where it shows, gliding on as it does.
      expect(l.gone(6)![0], `${gap}`).toBeCloseTo(was[0]!, 6);
      expect(l.gone(7) ?? (gap > 240 ? first : null)).toEqual(first);
      // A row goes on without a step back, and no further than a frame's worth.
      expect(l.at(5), `${gap}`).toBeLessThanOrEqual(was[1]! + 1e-6);
      expect(l.at(5), `${gap}`).toBeGreaterThan(was[1]! - 14);
      watched(l, [5, 4, 3, 2, 1], -1);
      expect([5, 4, 3, 2, 1].map((n) => l.at(n))).toEqual([40, 80, 120, 160, 200]);
    }
  });

  it('the row back: the rows below turn round where they are, and so does the row while it is still leaving; once it has left it comes in', () => {
    let turned = 0;
    for (let gap = 0; gap <= 400; gap += 7) {
      const l = list(box(6));
      l.to(ids(6, 4, 3, 2, 1));
      l.sched.advance(gap);
      const was = l.at(4);
      const left = gap < FRAME + 240 ? l.motion.leaving.get(t(5)) : undefined;
      // As it would show a frame later had it gone on leaving.
      const next = (what: Act['what']): number => shown(left!.acts.find((a) => a.what === what)!, l.sched.now + FRAME);
      const from = left ? [80 - 40, next('aside'), next('seen')] : [40, ASIDE, 0];
      l.to(box(6));
      expect(l.gone(5)).toBeNull();
      expect(Math.abs(l.at(4) - was), `${gap}`).toBeLessThan(14);
      expect(l.shows(5), `${gap}`).toEqual(from);
      if (left && gap > FRAME) {
        turned++;
        expect(l.acts(5)!.map((a) => a.slice(2)), `${gap}`).toEqual([[1, 240, 0, GLIDE], [0, 240, 0, GLIDE]]);
      }
      let last = l.shows(5);
      for (let ms = 0; ms < 400; ms += 4) {
        l.sched.advance(4);
        const now = l.shows(5);
        expect([now[0], now[1]! <= last[1]!, now[2]! >= last[2]!], `${gap}, ${ms}ms after`).toEqual([40, true, true]);
        last = now;
      }
      expect(last).toEqual([40, 0, 1]);
      expect([l.motion.idle, l.at(4)]).toEqual([true, 80]);
    }
    expect(turned).toBeGreaterThan(20);
  });

  it('the row back in another place than it left from: it glides there from where it shows', () => {
    const l = list(box(8));
    l.to(ids(8, 7, 5, 4, 3, 2, 1));
    l.sched.advance(100);
    l.to(ids(8, 5, 4, 3, 2, 1));
    l.sched.advance(60);
    // 6 left from the third place and 7, above it, a moment later: 6 comes back in the second.
    const [down, aside, seen] = l.gone(6)!;
    l.to(ids(8, 6, 5, 4, 3, 2, 1));
    const now = l.shows(6);
    expect(down).toBe(80);
    expect(now[0]).toBe(80);
    expect(now[1]! - aside!).toBeGreaterThan(0);
    expect(now[1]! - aside!).toBeLessThan(6);
    expect(seen! - now[2]!).toBeGreaterThanOrEqual(0);
    expect(seen! - now[2]!).toBeLessThan(0.1);
    watched(l, [6], -1);
    expect(l.shows(6)).toEqual([40, 0, 1]);
  });

  it('in the very frame it left in: nothing moves at all', () => {
    const l = list(box(5));
    l.to(ids(5, 4, 2, 1));
    l.to(box(5));
    expect(l.acts(3)).toBeUndefined();
    expect(l.shows(3)).toEqual([80, 0, 1]);
  });

  it('in the very frame the first one was set off: one glide, with one wait', () => {
    const l = list(box(5));
    l.to(ids(5, 3, 2, 1));
    l.to(ids(5, 2, 1));
    expect(l.acts(2)).toEqual([['down', 80, 0, 200, 50, GLIDE]]);
    // On its way, a row does not stop to wait.
    const k = list(box(5));
    k.to(ids(5, 3, 2, 1));
    k.sched.advance(120);
    k.to(ids(5, 2, 1));
    expect(k.acts(2)![0]!.slice(3, 5)).toEqual([200, 0]);
  });

  it('a row the second change does not touch goes on as it was', () => {
    const l = list(box(8));
    l.to(ids(8, 6, 5, 4, 3, 2, 1));
    l.sched.advance(100);
    const at = l.motion.rows.get(t(6))!.acts[0]!.at;
    l.to(ids(8, 6, 5, 4, 3, 2));
    expect(l.acts(6)).toEqual([['down', 40, 0, 200, 50, GLIDE]]);
    expect(l.motion.rows.get(t(6))!.acts[0]!.at).toBe(at);
  });

  it('a row that is still coming in leaves from there, not from full sight', () => {
    const l = list(ids(4, 3, 1));
    l.to(box(4));
    l.sched.advance(FRAME + 60 + 40);
    l.to(ids(4, 3, 1));
    const [, aside, seen] = l.gone(2)!;
    expect(aside).toBeGreaterThan(0);
    expect(aside).toBeLessThan(ASIDE);
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(1);
  });
});

describe('rows in cards', () => {
  /** Three cards: 9 8 7, then 6 5, then 4 3 2 1. Their upper edges stand at 0, 188 and 336, their rows from 44, 232 and 380 on. */
  const three = { cards: cut(7, 5, 1), sight: 800 };
  const what = (acts: Act[] | undefined) => acts?.map((a) => [a.what, a.from, a.to, a.ms, a.delay]);

  it('a row out of the middle of a card: what is below it closes up, in the cards below too, and the lower edge of its card with it', () => {
    const l = list(box(9), three);
    l.to(ids(9, 7, 6, 5, 4, 3, 2, 1));
    expect(l.gone(8)).toEqual([84, 0, 1]);
    const up = [['down', 40, 0, 200, 50]];
    for (const name of ['foot:1', 'head:2', 'foot:2', 'head:3', 'foot:3']) expect(what(l.part(name)), name).toEqual(up);
    for (const n of [7, 6, 5, 4, 3, 2, 1]) expect(l.acts(n)?.map((a) => a.slice(0, 5)), String(n)).toEqual(up);
    // The heading over it and the row above it stay where they are.
    expect([l.part('head:1'), l.acts(9)]).toEqual([undefined, undefined]);
    // A card below goes as one: its heading and its lower edge are one and the same glide.
    expect(l.part('head:2')![0]).toBe(l.part('foot:2')![0]);
  });

  it('the first row of a card leaves alone: the heading stays, and the next row comes up under it', () => {
    const l = list(box(9), three);
    l.to(ids(9, 8, 7, 5, 4, 3, 2, 1));
    expect([l.part('head:2'), l.gone(6), l.at(5)]).toEqual([undefined, [232, 0, 1], 272]);
    expect(what(l.part('foot:2'))).toEqual([['down', 40, 0, 200, 50]]);
  });

  it('the last row of a card takes it along, heading and all, and the cards below close up over the room of both', () => {
    const l = list(ids(9, 8, 6, 4, 3), { ...three });
    l.to(ids(9, 8, 4, 3));
    const leaves = [['seen', 1, 0, 160, 0], ['aside', 0, ASIDE, 240, 0]];
    for (const name of ['head:2', 'foot:2', t(6)]) expect(what(l.part(name)), name).toEqual(leaves);
    // It stands where it stood: 8 and 9 in a card of 132 above it, 16 between them.
    expect([l.motion.leaving.get('head:2')!.top, l.gone(6)![0]]).toEqual([148, 192]);
    for (const name of ['head:3', 'foot:3', t(4), t(3)]) expect(what(l.part(name)), name).toEqual([['down', 108, 0, 200, 50]]);
    expect(l.part('foot:1')).toBeUndefined();
    l.sched.drain();
    expect(l.motion.idle).toBe(true);
  });

  it('a row back makes room the same way, with its card when that was gone', () => {
    const l = list(ids(9, 8, 4, 3), { ...three });
    l.to(ids(9, 8, 6, 4, 3));
    const comes = [['seen', 0, 1, 240, 60], ['aside', ASIDE, 0, 240, 60]];
    for (const name of ['head:2', 'foot:2', t(6)]) expect(what(l.part(name)), name).toEqual(comes);
    for (const name of ['head:3', 'foot:3', t(4)]) expect(what(l.part(name)), name).toEqual([['down', -108, 0, 200, 0]]);
    l.sched.drain();
    // One more in that card: its heading stays, its lower edge goes down for it.
    l.to(ids(9, 8, 6, 5, 4, 3));
    expect([l.part('head:2'), what(l.part('foot:2')), what(l.part('head:3'))]).toEqual([undefined, [['down', -40, 0, 200, 0]], [['down', -40, 0, 200, 0]]]);
  });

  it('a card that comes back while it is still leaving turns round where it shows, as its row does', () => {
    const l = list(ids(9, 6, 3), { ...three });
    l.to(ids(9, 3));
    l.sched.advance(FRAME + 80);
    l.to(ids(9, 6, 3));
    const [card, row] = [what(l.part('head:2')), what(l.part(t(6)))];
    expect(card).toEqual(row);
    expect(card!.map((a) => a.slice(2))).toEqual([[1, 240, 0], [0, 240, 0]]);
    expect([Number(card![0]![1]) > 0, Number(card![0]![1]) < 0.5]).toEqual([true, true]);
    expect(l.motion.leaving.size).toBe(0);
  });

  it('at any moment every row stands in its card, 44px under the upper edge and 8px over the lower one, also when a second row leaves meanwhile', () => {
    for (let gap = 0; gap <= 320; gap += 20) {
      const l = list(box(9), three);
      l.to(ids(9, 7, 6, 5, 4, 3, 2, 1));
      l.sched.advance(gap);
      l.to(ids(9, 7, 6, 5, 4, 2, 1));
      for (let ms = 0; ms < 500; ms += 8) {
        const all = [l.at(9) - l.edge('head:1'), l.at(6) - l.edge('head:2'), l.at(4) - l.edge('head:3'), l.edge('foot:1') - l.at(7), l.edge('foot:2') - l.at(5), l.edge('foot:3') - l.at(1)];
        all.forEach((v, i) => expect(v, `${gap}ms, ${ms}ms after, ${i}`).toBeCloseTo(i < 3 ? 44 : 48, 6));
        l.sched.advance(8);
      }
      expect(l.motion.idle).toBe(true);
    }
  });

  it('a card takes part when any of it is in sight, one that is not does not', () => {
    // A hundred rows in the first card, and scrolled into the middle of it: neither of its edges is anywhere near.
    const l = list(box(120), { cards: cut(20, 10, 1), scroll: 2000 });
    l.to(box(120).filter((id) => id !== t(71)));
    expect([...l.motion.rows.keys()].filter((id) => !id.startsWith('thread'))).toEqual([]);
    // Scrolled to the end, where nothing can come up any more: what is above comes down, and the heading far above with it.
    const k = list(box(120), { cards: cut(20, 10, 1), scroll: 120 * 40 + 3 * 68 - 400 });
    k.to(box(120).filter((id) => id !== t(3)));
    expect(what(k.part('head:3'))).toEqual([['down', -40, 0, 200, 50]]);
    expect([k.part('foot:3'), k.part('head:1')]).toEqual([undefined, undefined]);
  });
});
