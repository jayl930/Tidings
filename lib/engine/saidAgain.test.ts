/**
 * e, e, Enter in a hurry, and Gmail lets the address of the email that was
 * asked for go by (saidAgain.ts): it is said once more, on the whole app, and until that email is up Gmail is sent
 * nowhere for what waits.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { HOME } from '../core/types';
import { letGo, num, t, watchedTab } from '../fakepage/watchedTab';
import { Sched } from '../sim/sched';
import { Course } from './course';
import type { Wheel } from './env';
import { AGAIN_MS, GAP_MS, SaidAgain } from './saidAgain';

afterEach(letGo);
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Two are archived, and the next one is asked for so long after the second. */
function asked(seed: number, swallows: number, enter: number) {
  const s = watchedTab(seed, 0, { quirks: { swallows } });
  s.gmail.newAfter = [471, 700];
  s.to(4);
  s.seen();
  s.key('e');
  s.pass(300);
  s.key('e');
  s.pass(enter);
  s.key('Enter');
  return s;
}

/** How long until it is up, ms. */
function quick(seed: number, swallows: number, enter: number) {
  const s = asked(seed, swallows, enter);
  let left = 0;
  const ms = s.until(() => {
    // (Sent on to it, and then to anything for what waits.)
    if (s.at(2)) left = 1;
    else if (left && s.gmail.address.startsWith('all/')) left = 2;
    return num(s.w.app.engine.showing()) === '2';
  });
  return { s, ms, trips: left === 2 };
}

describe('an email whose address Gmail lets go by', () => {
  it('is where we sent Gmail, also once it was asked for once more', () => {
    const sched = new Sched();
    let at = 'all/X';
    const wheel = { hash: () => at, go: (to: string) => void (at = to), now: () => sched.now, after: (ms: number, fn: () => void) => sched.after(ms, fn), steps: { at: () => null } } as unknown as Wheel;
    const course = new Course(wheel, () => {});
    const said = new SaidAgain(course, () => false, () => {});
    course.door.go('us', 'all/Y');
    said.sent();
    sched.advance(AGAIN_MS);
    expect([said.again(true), course.now]).toEqual(['said', 'inbox']);
    sched.advance(GAP_MS);
    expect([said.again(true), course.now, course.to, course.ours]).toEqual(['said', 'all/Y', 'all/Y', true]);
  });

  it('is asked for once more, and nothing else is asked of Gmail before it is up', () => {
    let lost = 0;
    for (const seed of SEEDS)
      for (const enter of [60, 146]) {
        const { s, ms, trips } = quick(seed, 1, enter);
        if (ms > AGAIN_MS) lost++;
        expect([ms < AGAIN_MS + 1100, trips], `seed ${seed}, ${enter}ms: ${ms}`).toEqual([true, false]);
        s.pass(12_000);
        expect([num(s.core.view.open), s.at(2), s.seen(), ...[4, 3].map((n) => s.gmail.box.get(t(n))!.inbox), ...[4, 3].map((n) => s.unread(n)[1])], `seed ${seed}, ${enter}ms`).toEqual(['2', true, { saw: '2', had: expect.any(String), native: false }, false, false, true, true]);
      }
    expect(lost).toBeGreaterThan(4);
  }, 120_000);

  it('one Gmail is only slow over comes up all the same, and stays', () => {
    for (const seed of SEEDS) {
      const s = watchedTab(seed, 0);
      s.gmail.newAfter = [2000, 3200];
      s.to(4);
      s.seen();
      s.key('e');
      s.pass(300);
      s.key('e');
      s.pass(146);
      s.key('Enter');
      expect(s.until(() => num(s.w.app.engine.showing()) === '2'), `seed ${seed}`).toBeLessThan(7000);
      s.pass(12_000);
      expect([num(s.core.view.open), s.at(2), s.seen().saw], `seed ${seed}`).toEqual(['2', true, '2']);
    }
  }, 120_000);

  it('is not asked for once more where the user has closed it or gone on by then: it never comes up, and stays unread', () => {
    for (const [keys, up] of [
      [['Escape'], '-'],
      [['j'], '1'],
      [['Escape', 'j', 'Enter'], '1'],
    ] as const) {
      let lost = 0;
      for (const seed of SEEDS) {
        const s = asked(seed, 1, 60);
        const steps = s.gmail.history.length;
        s.pass(AGAIN_MS - 200);
        if (num(s.w.app.engine.showing()) === '2') continue;
        lost++;
        s.seen();
        for (const key of keys) s.key(key), s.pass(20);
        s.pass(9000);
        const what = `seed ${seed}, ${keys.join(' ')}`;
        expect([num(s.core.view.open), s.seen().had.split(' ').includes('2'), s.unread(2)], what).toEqual([up, false, [true, true]]);
        expect(s.gmail.history.length, what).toBeLessThanOrEqual(steps + 1);
      }
      expect(lost, keys.join(' ')).toBeGreaterThan(2);
    }
  }, 120_000);

  it('is gone to over the same step of the history: one Back leads to the list', () => {
    let lost = 0;
    for (const seed of SEEDS) {
      const s = asked(seed, 1, 60);
      s.until(() => s.at(2));
      const steps = s.gmail.history.length;
      lost += s.until(() => num(s.w.app.engine.showing()) === '2') > AGAIN_MS ? 1 : 0;
      s.pass(200);
      expect([s.gmail.history.length, s.gmail.backLeadsToList()], `seed ${seed}`).toEqual([steps, true]);
    }
    expect(lost).toBeGreaterThan(2);
  }, 120_000);

  it('one that is asked for from a list is waited for: from there none was ever lost', () => {
    let stood = 0;
    for (const seed of SEEDS) {
      const s = watchedTab(seed, 0);
      s.to(4);
      s.pass(3000);
      s.gmail.newAfter = [2000, 3200];
      // (On the list the user looks at: ahead.ts.)
      if (s.gmail.address === 'inbox/p2') stood++;
      s.key('Enter');
      s.until(() => s.at(4));
      const at = new Set<string>();
      while (num(s.w.app.engine.showing()) !== '4') s.pass(20, () => at.add(s.gmail.address));
      expect(at.size, `seed ${seed}: ${[...at].join(' ')}`).toBeLessThanOrEqual(1);
    }
    expect(stood).toBeGreaterThan(4);
  }, 120_000);

  it('one that is not in the inbox is shown as any other, also where the one Gmail was sent on from has come up in between', () => {
    // (Random use, "3,paged": Gmail had written an address of its own over ours by then, and the email counted as a view of Gmail's own. Nothing was asked of Gmail for 6s, and no email was up.)
    let again = 0;
    for (const seed of SEEDS) {
      const s = watchedTab(seed, 1);
      // (Gmail is at its inbox when it is asked. Nobody touches a key here, so the Undo on offer would not keep it there: ahead.ts.)
      s.w.app.engine.ahead.finds = null;
      // (On Home its row stays.)
      s.core.actOn([t(9)], { type: 'star', on: true });
      s.core.show(HOME, 'list');
      s.pass(3000);
      s.core.actOn([t(9)], { type: 'archive' });
      s.pass(8000);
      s.gmail.newAfter = [2000, 2400];
      s.core.actOn([t(2)], { type: 'star', on: true });
      s.until(() => s.at(2, 'all'));
      s.pass(30);
      s.core.open(t(9));
      const ms = s.until(() => num(s.w.app.engine.showing()) === '9');
      if (ms > AGAIN_MS) again++;
      expect(ms, `seed ${seed}`).toBeLessThan(6000);
      s.pass(200);
      expect([num(s.core.view.open), s.seen().native], `seed ${seed}`).toEqual(['9', false]);
    }
    expect(again).toBeGreaterThan(0);
  }, 120_000);
});
