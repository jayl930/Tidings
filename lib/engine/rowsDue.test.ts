/** Mail brought back behind an open email, and how long its rows are waited for (rowsDue.ts). In a tab: lib/app/reloadOpen.test.ts. */
import { describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { Sched } from '../sim/sched';
import { ROW_MS, RowsDue } from './rowsDue';

const [UP, NEXT, A, B]: ThreadId[] = ['thread-f:1', 'thread-f:2', 'thread-f:3', 'thread-f:4'];

/** Gmail has left the email `UP`, and brought A and B back. */
function trip() {
  const sched = new Sched();
  const drawn = new Set<ThreadId>();
  let again = 0;
  const after = (ms: number, fn: () => void) => {
    let on = true;
    sched.after(ms, () => on && fn());
    return () => void (on = false);
  };
  const due = new RowsDue({ after }, (id) => drawn.has(id), () => void again++);
  due.leaves(UP!);
  due.told([A!, B!]);
  return { sched, drawn, due, looks: () => again };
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
