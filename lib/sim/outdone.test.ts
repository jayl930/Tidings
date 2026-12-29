/** Which "mark as unread" a later key of the user's went before, for random use (outdone.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING, inView } from '../core/bundles';
import { Commands } from '../core/commands';
import { Mail } from '../core/mail';
import { INBOX, type Op } from '../core/types';
import { outdone, Stood, takenBack, undoneSince } from './outdone';
import { mail } from './world';

const READ: Op = { type: 'read', on: true };
const UNREAD: Op = { type: 'read', on: false };

/** Marked as unread with Gmail's own button, which Gmail says nothing about. `opened`: the mail comes up behind our list after that. Then it is marked as read with our key, and that is done. */
function scene(opened: boolean) {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
  const row = mail('t1', [], { unread: false });
  m.observe(INBOX, m.tick(), [row], true);
  const cs = new Commands(m);
  const theirs = cs.enter(UNREAD, ['t1'], { hand: -1 });
  cs.check(theirs);
  const ours = cs.add(READ, ['t1'])!;
  if (opened) cs.peeked('t1');
  const next = cs.next((_, ids) => ids);
  if (next) {
    // (Gmail has it as read: there is nothing left to tell it.)
    if (!next[1].length) cs.skip(next[0]);
    else cs.start(next[0], next[1]), cs.told(next[0]), cs.acked(next[0]);
  }
  while (cs.owes()) cs.mend();
  return { cs, theirs, ours, row };
}

describe('"mark as unread" that Gmail said nothing about, and "mark as read" after it', () => {
  it('with the mail opened behind our list in between both are over, and the mail is as the later one says', () => {
    const { cs, theirs, ours, row } = scene(true);
    expect([ours.state, theirs.state, cs.open(), cs.failures]).toEqual(['done', 'done', [], []]);
    expect(outdone(cs, theirs, 't1', row)).toBe(true);
    // (Nothing else speaks for it: not mail that is as neither says, and not a change to other mail.)
    expect([outdone(cs, theirs, 't1', { ...row, unread: true }), outdone(cs, theirs, 't2', row), outdone(cs, ours, 't1', row)]).toEqual([false, false, false]);
  });

  it('else the later one waits for Gmail to show what it made of the first', () => {
    const { cs, theirs, ours, row } = scene(false);
    expect([ours.state, theirs.state]).toEqual(['queued', 'checking']);
    expect(outdone(cs, theirs, 't1', row)).toBe(false);
  });
});

describe('"mark as unread" that is taken back with z before Gmail was told of all its mail', () => {
  /** Two are marked as unread, Gmail has made the first so. `z`: the user takes it back. */
  function parts(z: boolean) {
    const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
    const rows = [mail('t1', [], { unread: false }), mail('t2', [], { unread: false })];
    m.observe(INBOX, m.tick(), rows, true);
    const cs = new Commands(m);
    const c = cs.add(UNREAD, ['t1', 't2'])!;
    cs.start(c, ['t1'], ['t2']);
    cs.told(c);
    cs.acked(c);
    cs.start(c, ['t2']);
    const back = z ? cs.undo()! : null;
    cs.told(c);
    cs.acked(c);
    expect(c.state).toBe('done');
    return { cs, c, back, read: rows[0]! };
  }

  it('is not held against it where the mail is read, as the z asks', () => {
    const { cs, c, back, read } = parts(true);
    expect([back!.op, back!.state]).toEqual([READ, 'queued']);
    expect(takenBack(cs, c, 't1', read)).toBe(true);
    // (Not for mail the z is not about, and not once nothing came of the z.)
    expect(takenBack(cs, c, 't3', read)).toBe(false);
    cs.fail(back!);
    expect(takenBack(cs, c, 't1', read)).toBe(false);
  });

  it('is held against it where nobody took it back: the unread mail is lost', () => {
    const { cs, c, read } = parts(false);
    expect([takenBack(cs, c, 't1', read), outdone(cs, c, 't1', read)]).toEqual([false, false]);
  });
});

describe('a change whose z Gmail has made before any look showed the change itself', () => {
  const scene = () => {
    const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
    const row = mail('t1');
    m.observe(INBOX, m.tick(), [row], true);
    const cs = new Commands(m);
    const c = cs.enter(READ, ['t1'], { hand: -1 });
    return { cs, c, z: cs.undo()!, row };
  };

  it('is not held against it where the mail is as the z asks', () => {
    const { cs, c, z, row } = scene();
    expect(undoneSince(cs, c, 't1', row, (cmd) => cmd === z.id)).toBe(true);
  });

  it('is held against it as long as Gmail has not made the z, where the mail is not as that asks, and for other mail', () => {
    const { cs, c, z, row } = scene();
    expect([undoneSince(cs, c, 't1', row, () => false), undoneSince(cs, c, 't1', { ...row, unread: false }, (cmd) => cmd === z.id), undoneSince(cs, c, 't2', row, () => true)]).toEqual([false, false, false]);
  });
});

describe('a change that goes in parts, and mail of an earlier part that is another way by the time all of it is done', () => {
  it('counts as it was when that part was taken for made', () => {
    for (const was of [true, false]) {
      const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
      m.observe(INBOX, m.tick(), [mail('t1', [], { unread: false }), mail('t2', [], { unread: false })], true);
      const cs = new Commands(m);
      const c = cs.add(UNREAD, ['t1', 't2'])!;
      const stood = new Stood();
      cs.start(c, ['t1'], ['t2']);
      cs.told(c);
      stood.look(c, () => true);
      expect(stood.has(c, 't1')).toBe(false);
      cs.acked(c);
      stood.look(c, () => was);
      // (What comes later does not count, for better or worse.)
      stood.look(c, () => !was);
      cs.start(c, ['t2']);
      cs.told(c);
      cs.acked(c);
      stood.look(c, () => false);
      expect([c.state, stood.has(c, 't1'), stood.has(c, 't2')]).toEqual(['done', was, false]);
    }
  });
});
