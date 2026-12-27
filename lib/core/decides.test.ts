/**
 * Mail nobody has read that was opened behind our list, while a change of the
 * user's to just that (read or unread) waited in the queue: that change is to
 * decide how the mail is in the end. But it decides only of the mail it is
 * about once it is over. A change to several goes in parts, and z takes from
 * it what Gmail was not told yet: called done of the others, it had said
 * nothing of this one, and the mail stayed read (random use, seeds 1053 and
 * 1146).
 */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING, inView } from './bundles';
import { Commands } from './commands';
import { Mail } from './mail';
import { INBOX, type Command, type Op, type ThreadId } from './types';

const READ: Op = { type: 'read', on: true };
const oneByOne = (_: Command, ids: ThreadId[]): ThreadId[] => ids.slice(0, 1);

/** Two unread emails are marked as read in one go, the second was opened behind our list (or not yet), and Gmail is being told of the first. */
function parted(peeked = true): { m: Mail; cs: Commands; c: Command } {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
  m.observe(INBOX, m.tick(), [mail('t1'), mail('t2')], true);
  const cs = new Commands(m);
  const c = cs.add(READ, ['t1', 't2'])!;
  if (peeked) cs.peeked('t2');
  expect(cs.owes()).toBe(false);
  const [next, ids, later] = cs.next(oneByOne)!;
  cs.start(next, ids, later);
  expect([next, ids, later]).toEqual([c, ['t1'], ['t2']]);
  return { m, cs, c };
}
const mends = (cs: Commands): ThreadId[] => cs.open().filter((c) => c.mends).flatMap((c) => c.ids);

describe('a change that was to say whether mail opened behind our list is read', () => {
  it('says nothing of the part z took from it before Gmail was told: that mail is made unread again', () => {
    const { m, cs, c } = parted();
    cs.undo();
    expect([c.ids, cs.owes()]).toEqual([['t1'], true]);
    cs.mend();
    expect([mends(cs), cs.owes(), m.shown('t2')!.unread]).toEqual([['t2'], false, true]);
    cs.told(c);
    cs.acked(c);
    expect([c.state, cs.owes(), mends(cs)]).toEqual(['done', false, ['t2']]);
  });

  it('decides as ever where it was made: the mail is read, and nothing is made unread again', () => {
    const { m, cs, c } = parted();
    cs.told(c);
    cs.acked(c);
    cs.start(c, ['t2']);
    cs.told(c);
    cs.acked(c);
    expect([c.state, cs.owes()]).toEqual(['done', true]);
    cs.mend();
    expect([mends(cs), cs.owes(), m.shown('t2')!.unread]).toEqual([[], false, false]);
  });

  it('is the later word where the mail comes up with that part of it still to be told', () => {
    const { cs, c } = parted(false);
    cs.told(c);
    cs.peeked('t2');
    expect([c.later, cs.owes()]).toEqual([['t2'], false]);
  });

  it('gives way to what the user has done to that mail with Gmail itself since: nothing is made unread after that', () => {
    const { cs, c } = parted();
    cs.told(c);
    cs.overtaken(READ, ['t2']);
    expect([c.ids, cs.owes()]).toEqual([['t1'], false]);
  });

  it('also where they marked it as unread there: it is as they want it, and Gmail is not sent out to be told that once more', () => {
    const { cs, c } = parted();
    cs.told(c);
    cs.overtaken({ type: 'read', on: false }, ['t2']);
    expect([c.ids, cs.owes()]).toEqual([['t1'], false]);
    cs.mend();
    expect(mends(cs)).toEqual([]);
  });
});
