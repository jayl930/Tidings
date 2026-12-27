/** Which "mark as unread" a later key of the user's went before, for random use (outdone.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING, inView } from '../core/bundles';
import { Commands } from '../core/commands';
import { Mail } from '../core/mail';
import { INBOX, type Op } from '../core/types';
import { outdone } from './outdone';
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
