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

/**
 * Three emails are marked in one go. Gmail has made it for the first, whose row
 * has shown it, and is being told of the second (seed 3529 of lib/fakepage).
 */
function firstMade(on = false): { m: Mail; cs: Commands; c: Command; rest: () => void } {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
  const row = (id: ThreadId, unread: boolean) => m.observe(INBOX, m.tick(), [mail(id, [], { unread })], false);
  m.observe(INBOX, m.tick(), ['t1', 't2', 't3'].map((id) => mail(id, [], { unread: on })), true);
  const cs = new Commands(m);
  const c = cs.add({ type: 'read', on }, ['t1', 't2', 't3'])!;
  const part = (id: ThreadId): void => {
    const [next, ids, later] = cs.next((x, all) => (x === c ? all.slice(0, 1) : []))!;
    expect([next, ids]).toEqual([c, [id]]);
    cs.start(next, ids, later);
  };
  const made = (id: ThreadId): void => {
    cs.told(c);
    cs.evidence(row(id, !on));
  };
  part('t1');
  made('t1');
  part('t2');
  expect([c.state, c.told, c.proven]).toEqual(['running', false, ['t1']]);
  return { m, cs, c, rest: () => (made('t2'), part('t3'), made('t3')) };
}

describe('mail that comes up in Gmail after its own part of such a change was made', () => {
  const ways: [string, (cs: Commands) => void][] = [
    ['late, as the user had gone on from it', (cs) => cs.peeked('t1', true)],
    ['behind our list', (cs) => cs.peeked('t1')],
    ['for the user, who went on before they had seen it', (cs) => cs.passedBy(['t1'])],
  ];
  it.each(ways)('%s: it is made unread again, for that change says nothing of it any more', (_, up) => {
    const { m, cs, c, rest } = firstMade();
    up(cs);
    if (cs.owes()) cs.mend();
    expect([mends(cs), m.shown('t1')!.unread]).toEqual([['t1'], true]);
    rest();
    expect([c.state, mends(cs), m.shown('t1')!.unread]).toEqual(['done', ['t1'], true]);
  });

  it('is left to that change where its own part is still to come', () => {
    const { m, cs, c, rest } = firstMade();
    m.observe(INBOX, m.tick(), [mail('t3', [], { unread: true })], false);
    cs.peeked('t3');
    expect(cs.owes()).toBe(false);
    rest();
    if (cs.owes()) cs.mend();
    expect([c.state, mends(cs), m.shown('t3')!.unread]).toEqual(['done', [], true]);
  });

  it('stays read where the user has marked it as read since: that is their last word', () => {
    const { m, cs, rest } = firstMade();
    cs.add(READ, ['t1']);
    cs.peeked('t1', true);
    expect(cs.owes()).toBe(false);
    rest();
    if (cs.owes()) cs.mend();
    expect([mends(cs), m.shown('t1')!.unread]).toEqual([[], false]);
  });

  it('stays read where they take the change back with z after it came up', () => {
    const { m, cs, c } = firstMade();
    cs.peeked('t1', true);
    cs.mend();
    const back = cs.undo()!;
    expect(back.op).toEqual(READ);
    expect(back.ids).toContain('t1');
    expect(m.shown('t1')!.unread).toBe(false);
    cs.told(c);
    cs.acked(c);
    // Whatever goes to Gmail, in its order: the last word on it is z's.
    let last: Op | null = null;
    for (let n = 0; n < 9 && cs.open().length; n++) {
      if (cs.owes()) cs.mend();
      const go = cs.next((_, ids) => ids);
      if (!go) break;
      cs.start(...go);
      if (go[1].includes('t1')) last = go[0].op;
      if (go[1].length) cs.told(go[0]), cs.acked(go[0]);
      else cs.skip(go[0]);
    }
    expect([cs.open().length, last === null || (last as Op & { on: boolean }).on, m.shown('t1')!.unread]).toEqual([0, true, false]);
  });

  it('stays read where they had marked all of them as read, and it was gone from Gmail before they saw it', () => {
    const { m, cs, c, rest } = firstMade(true);
    cs.passedBy(['t1']);
    rest();
    if (cs.owes()) cs.mend();
    expect([c.state, mends(cs), m.shown('t1')!.unread]).toEqual(['done', [], false]);
  });
});
