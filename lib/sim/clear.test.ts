/**
 * A bundle of 120 conversations over three pages of the inbox, cleared with
 * one key against the model of Gmail. The rows on Gmail's first page go in
 * one go, and so do the ones that come up there once those have left.
 * Conversations further down go one after the other by their ids, which
 * takes Gmail minutes: the screen is done with all of them at once all the
 * same, z stops what Gmail was not told yet, and an email the user asks
 * for meanwhile does not wait for the lot. (Most of them go by way of a
 * search now, core/gather.test.ts. This is what is left where that comes to
 * nothing, so it is turned off here.)
 */
import { describe, expect, it } from 'vitest';
import { labelView, type Facts } from '../core/types';
import { ALL_HABITS, NO_HABITS, type Habits } from './fakeGmail';
import { mail, started, type World } from './world';

const WORK = labelView('Work');
const NEWS = labelView('News');
const box = (n: number, isWork: (i: number) => boolean): Facts[] => Array.from({ length: n }, (_, i) => mail('t' + (i + 1), [isWork(i) ? 'Work' : 'News'], { unread: i % 3 !== 0 }));
/** 50 conversations to a page. Work's are all over the three pages, 40 of them on the first. */
const MIXED = box(150, (i) => i % 5 !== 4);
/** The first page has none of them: they fill the three after it, but for the last one's foot. */
const DEEP = box(170, (i) => i >= 50);
const idsOf = (mails: readonly Facts[], label: string): string[] => mails.filter((f) => f.labels[0] === label).map((f) => f.id);

const start = (mails: readonly Facts[], seed = 1, habits: Partial<Habits> = NO_HABITS): World => {
  const w = started(mails, { page: 50, seed, habits, gathers: false });
  w.core.show(WORK, 'panel');
  expect([w.core.rows().length, w.core.rows()]).toEqual([120, idsOf(mails, 'Work')]);
  return w;
};
const inbox = (w: World): string[] => w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox);
/** How many conversations Gmail was told of each time, for a key of the user's. (Opened by its id, unread mail is read then, and is made unread again.) */
const told = (w: World, from = 0): number[] => w.calls.slice(from).flatMap((c) => (c.type === 'act' && !w.core.commands.get(c.cmd)?.mends ? [c.ids.length] : []));
const sum = (all: number[]): number => all.reduce((a, b) => a + b, 0);
/** Everything about the mail but whether it is in the inbox or in Trash is as it was before: what was unread is unread. */
const untouched = (w: World, mails: readonly Facts[]): void => {
  for (const f of mails) expect({ ...w.gmail.box.get(f.id)!, inbox: true, trash: undefined }, f.id).toEqual({ ...f, trash: undefined });
};

describe('a bundle of 120 conversations over three pages of the inbox', () => {
  it.each([
    ['archive', 'mixed'],
    ['trash', 'mixed'],
    ['archive', 'deep'],
    ['trash', 'deep'],
  ] as const)('%s, %s: gone from the screen at once and whole, in the end from Gmail too, and no other mail is touched', (type, how) => {
    const mails = how === 'mixed' ? MIXED : DEEP;
    const [work, news] = [idsOf(mails, 'Work'), idsOf(mails, 'News')];
    const w = start(mails);
    const from = w.calls.length;
    const c = w.core.clear({ type })!;
    expect([c.ids, w.core.rows(WORK), w.core.view.key, w.core.rows()]).toEqual([work, [], NEWS, news]);
    w.core.watch(() => expect(w.core.rows(WORK)).toEqual([]));
    w.sched.drain();
    expect([inbox(w), w.core.rows(WORK), w.core.rows(), w.core.failures()]).toEqual([news, [], news, []]);
    expect(work.filter((id) => !!w.gmail.box.get(id)!.trash).length).toBe(type === 'trash' ? 120 : 0);
    // A page's worth at a time, or one by one: each once.
    const all = told(w, from);
    expect([all[0], sum(all)]).toEqual([how === 'mixed' ? 40 : 1, 120]);
    expect(all.length).toBe(how === 'mixed' ? 5 : 120);
    untouched(w, mails);
  });

  it('z after all of it was done brings all of it back, on screen at once, each conversation where it was', () => {
    for (const mails of [MIXED, DEEP]) {
      const w = start(mails);
      const work = idsOf(mails, 'Work');
      w.core.clear({ type: 'archive' });
      w.sched.drain();
      w.sched.advance(60_000);
      w.core.undo();
      expect([w.core.view.key, w.core.view.cursor, w.core.view.zone, w.core.rows()]).toEqual([WORK, work[0], 'panel', work]);
      w.sched.drain();
      expect([w.core.rows(), w.core.view.key, w.core.failures()]).toEqual([work, WORK, []]);
      expect(inbox(w)).toEqual(mails.map((f) => f.id));
      untouched(w, mails);
    }
  });

  it('z in the middle of it: what Gmail was not told yet it is never told, and the rest comes back', () => {
    for (const mails of [MIXED, DEEP]) {
      for (const ms of [0, 200, 3000, 15_000, 40_000]) {
        const w = start(mails);
        const from = w.calls.length;
        w.core.clear({ type: 'archive' });
        w.sched.advance(ms);
        const so = sum(told(w, from));
        if (mails === DEEP) expect([so > 0, so < 100], `${ms}ms`).toEqual([true, true]);
        w.core.undo();
        expect([w.core.rows(), w.core.view.key], `${ms}ms`).toEqual([idsOf(mails, 'Work'), WORK]);
        w.sched.drain();
        expect(w.calls.slice(from).flatMap((c) => (c.type === 'act' && c.op.type === 'archive' ? c.ids : [])).length, `${ms}ms`).toBe(so);
        expect([inbox(w), w.core.rows(), w.core.failures()], `${ms}ms`).toEqual([mails.map((f) => f.id), idsOf(mails, 'Work'), []]);
        untouched(w, mails);
      }
    }
  });

  it('an email opened meanwhile waits for one conversation at most, nothing goes on under it, and the others go after it', () => {
    for (const ms of [0, 100, 2000, 7000, 30_000]) {
      const w = start(DEEP);
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      const from = w.calls.length;
      const at = w.sched.now;
      w.core.open('t5');
      while (w.gmail.opened !== 't5' && w.sched.now - at < 60_000) w.sched.advance(10);
      // What was under way, and the email itself: 2s each at the most.
      expect(w.sched.now - at, `${ms}ms`).toBeLessThan(4000);
      w.sched.advance(20_000);
      expect(told(w, from), `${ms}ms`).toEqual([]);
      w.core.close();
      w.sched.drain();
      expect([inbox(w), w.core.rows(WORK), w.core.failures()], `${ms}ms`).toEqual([idsOf(DEEP, 'News'), [], []]);
    }
  });

  it('with every habit Gmail has the screen shows in the end what Gmail has, and what is left of the bundle was said not to have worked', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const mails = seed % 2 ? MIXED : DEEP;
      const w = start(mails, seed, ALL_HABITS);
      w.core.clear({ type: 'archive' });
      w.sched.drain();
      const left = inbox(w).filter((id) => idsOf(mails, 'Work').includes(id));
      expect([w.core.rows(WORK), idsOf(mails, 'News').every((id) => w.gmail.box.get(id)!.inbox)], `seed ${seed}`).toEqual([left, true]);
      if (left.length) expect(w.core.failures().length, `seed ${seed}`).toBeGreaterThan(0);
    }
  });
});
