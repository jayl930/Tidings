/** Mail brought back behind an open email, and how long its rows are waited for (rowsDue.ts). In a tab: lib/app/reloadOpen.test.ts. */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { LOAD_MS, ROW_MS, RowsDue, SHOWN_MS } from './rowsDue';

const [UP, NEXT, A, B]: ThreadId[] = ['thread-f:1', 'thread-f:2', 'thread-f:3', 'thread-f:4'];

/** Gmail has left the email `UP`, and brought A and B back. */
function trip(o: { refresh?: boolean } = {}) {
  const sched = new Sched();
  const drawn = new Set<ThreadId>();
  let again = 0;
  let presses = 0;
  const after = (ms: number, fn: () => void) => {
    let on = true;
    sched.after(ms, () => on && fn());
    return () => void (on = false);
  };
  const due = new RowsDue({ after }, (id) => drawn.has(id), () => !!o.refresh && !!++presses, () => void again++);
  due.leaves(UP!);
  due.told([A!, B!]);
  return { sched, drawn, due, looks: () => again, presses: () => presses };
}

describe('the rows of mail brought back behind an open email', () => {
  it("are waited for with Gmail's list on show, until the last of them is there", () => {
    const { sched, drawn, due } = trip();
    expect(due.before(UP!)).toBe(true);
    drawn.add(A!);
    expect(due.waits(UP!)).toBe(true);
    sched.advance(ROW_MS - 50);
    expect(due.waits(UP!)).toBe(true);
    drawn.add(B!);
    expect([due.waits(UP!), due.before(UP!)]).toEqual([false, false]);
  });

  it("and are asked for by Gmail's Refresh in the same visit where they do not come: until that is back, or for so long at the most", () => {
    for (const back of [true, false]) {
      const { sched, due, presses } = trip({ refresh: true });
      expect(due.waits(UP!)).toBe(true);
      sched.advance(ROW_MS - 10);
      expect(presses()).toBe(0);
      sched.advance(20);
      expect([presses(), due.waits(UP!)]).toEqual([1, true]);
      if (back) due.loaded();
      else sched.advance(LOAD_MS);
      expect([presses(), due.waits(UP!), due.before(UP!)]).toEqual([1, false, false]);
      due.done();
      // (Once the email is closed they are asked for again, if they did not come.)
      due.late();
      sched.advance(SHOWN_MS + 10);
      expect(due.late()).toBe(!back);
    }
  });

  it('that come by themselves with the list, or 0.2s after it: Refresh is not pressed, for it takes Gmail\'s own Undo away', () => {
    const { sched, drawn, due, presses } = trip({ refresh: true });
    expect(due.waits(UP!)).toBe(true);
    drawn.add(A!);
    sched.advance(200);
    expect([presses(), due.waits(UP!)]).toEqual([0, true]);
    drawn.add(B!);
    expect(due.waits(UP!)).toBe(false);
    sched.advance(LOAD_MS);
    expect(presses()).toBe(0);
  });

  it("with no email wanted it is said once that Gmail's list lacks them, a moment after it came on show", () => {
    const { sched, due, drawn, looks } = trip();
    expect(due.late()).toBe(false);
    sched.advance(SHOWN_MS - 10);
    expect([due.late(), looks()]).toEqual([false, 0]);
    sched.advance(20);
    expect([looks(), due.late(), due.late()]).toEqual([1, true, false]);
    due.told([A!]);
    due.late();
    drawn.add(A!);
    sched.advance(SHOWN_MS + 10);
    expect(due.late()).toBe(false);
  });

  it('but not for long, and once: then the email comes back without them', () => {
    const { sched, due, looks } = trip();
    expect(due.waits(UP!)).toBe(true);
    sched.advance(ROW_MS + 1);
    expect([looks(), due.waits(UP!), due.before(UP!)]).toEqual([1, false, false]);
  });

  it('not for another email than the one Gmail has left, nor for one that is opened later', () => {
    const { sched, due, looks } = trip();
    expect([due.before(NEXT!), due.waits(NEXT!)]).toEqual([false, false]);
    due.waits(UP!);
    due.done();
    sched.advance(ROW_MS + 1);
    expect([looks(), due.before(UP!)]).toEqual([0, false]);
  });
});
