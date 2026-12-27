/**
 * Two changes that are the opposite of each other (a star off and on again, a
 * label, deleted and brought back), and Gmail could not be told of the second at
 * its first try. It waits for another then, and is on the screen all that time.
 *
 * It was not where a change given after the two had been told before them: mail
 * that was opened behind our list is made unread again first, and what the user
 * does with Gmail itself is told the moment they do it. The second one was put
 * back before that one, and so below the first (Mail.change). Seed "1,backs" of
 * lib/fakepage: the star was gone from the screen while it waited, and mail
 * brought back was out of the list.
 *
 * The mail here has no row in the inbox, or the read of it that is made after
 * the refusal is cut short: else that shows the mail as the first change left it,
 * and nothing is left for the second to be below.
 */
import { describe, expect, it } from 'vitest';
import type { Command, Facts, Op, ThreadId } from './types';
import { isNoop } from './ops';
import { mail, started, type World } from '../sim/world';

const T: ThreadId = 't3';
const LABEL: Op = { type: 'label', label: 'B', on: true };
const pairs: [string, Op, Op, Partial<Facts>?][] = [
  ['a star', { type: 'star', on: false }, { type: 'star', on: true }, { starred: true }],
  ['no star', { type: 'star', on: true }, { type: 'star', on: false }],
  ['a label', { type: 'label', label: 'A', on: false }, { type: 'label', label: 'A', on: true }],
  ['no label', { type: 'label', label: 'C', on: true }, { type: 'label', label: 'C', on: false }],
  ['back from the archive', { type: 'archive' }, { type: 'inbox', from: 'archive' }],
  ['back from Trash', { type: 'trash' }, { type: 'inbox', from: 'trash' }],
  ['unread', { type: 'read', on: true }, { type: 'read', on: false }],
];

/**
 * The third of three mails, one row to a page: it is on a further one, and Gmail
 * opens it by its id for whatever it is told. Gmail cannot be told of the last of
 * these changes at the first try, and says what it has of the inbox only in part
 * after that. `meanwhile`: what the user does as Gmail is on its way to the one before.
 */
function played(ops: Op[], more: Partial<Facts> = {}, meanwhile?: (w: World) => void): { w: World; last: Command; lost: string[] } {
  const w = started([mail('t1', ['A']), mail('t2', ['A']), mail(T, ['A'], more)], { page: 1 });
  let last: Command | undefined;
  const act = w.gmail.act.bind(w.gmail);
  w.gmail.act = (cmd, ...rest) => {
    if (cmd !== last?.id) {
      act(cmd, ...rest);
      if (last && cmd === last.id - 1) meanwhile?.(w);
      return;
    }
    w.gmail.act = act;
    w.gmail.habits.cutRead = 1;
    w.gmail.emit({ type: 'refused', cmd });
  };
  for (const op of ops) last = w.core.actOn([T], op)!;
  const lost: string[] = [];
  w.core.watch(() => void (isNoop(last!.op, w.core.facts(T)!) || lost.push(`${last!.state}, try ${last!.tries}`)));
  return { w, last: last!, lost };
}

describe('the second of two opposite changes, that Gmail could not be told of at first,', () => {
  // (Of a label, or where the mail is, the look at it that comes with each such way tells before that.)
  it.each(pairs.slice(0, 2))('is on the screen until it is made, though the mail was made unread again before the two: %s', (_, first, second, more) => {
    const { w, last, lost } = played([LABEL, first, second], more);
    w.sched.drain();
    expect(last).toMatchObject({ state: 'done', tries: 2 });
    expect(lost).toEqual([]);
    expect(isNoop(second, w.gmail.box.get(T)!)).toBe(true);
    expect(w.gmail.box.get(T)!.unread).toBe(true);
  });

  it.each(pairs)('and though the user has done something else to that mail with Gmail itself: %s', (_, first, second, more) => {
    const { w, last, lost } = played([LABEL, first, second], { unread: second.type === 'read', ...more });
    // (Something no look at the mail by its id tells.)
    const theirs: Op = second.type === 'star' ? { type: 'read', on: false } : { type: 'star', on: true };
    w.runner.handle({ type: 'theirs', cmd: -1, op: theirs, ids: [T] });
    w.runner.handle({ type: 'acked', cmd: -1, undo: true });
    w.sched.drain();
    expect(last).toMatchObject({ state: 'done', tries: 2 });
    expect(lost).toEqual([]);
    expect(isNoop(second, w.gmail.box.get(T)!)).toBe(true);
  });

  // (A snooze is made by Gmail alone, and is never told a second time itself.)
  it.each(pairs.slice(0, 4))('and though they snoozed it with Gmail as that was on its way to the first of the two: %s', (_, first, second, more) => {
    const { w, last, lost } = played([LABEL, first, second], { unread: false, ...more }, ({ runner }) => {
      runner.handle({ type: 'theirs', cmd: -1, op: { type: 'archive' }, ids: [T], only: true });
      runner.handle({ type: 'acked', cmd: -1, undo: true });
    });
    w.sched.drain();
    expect(last).toMatchObject({ state: 'done', tries: 2 });
    expect(lost).toEqual([]);
    expect(isNoop(second, w.gmail.box.get(T)!)).toBe(true);
  });
});
