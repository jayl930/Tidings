import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING, inView } from './bundles';
import { adopt } from './byHand';
import { Commands, MAX_READS, MAX_TRIES, MEND_TRIES } from './commands';
import { Mail } from './mail';
import { byId, INBOX, type Command, type Facts, type Op, type ThreadId } from './types';

const ARCHIVE: Op = { type: 'archive' };
const always = (_c: Command, ids: ThreadId[]) => ids;

function setup(): { m: Mail; cs: Commands; rows: Facts[] } {
  const m = new Mail((v, f) => inView(v, f, DEFAULT_GROUPING));
  const rows = [mail('t1', ['A']), mail('t2', ['A']), mail('t3')];
  m.observe(INBOX, m.tick(), rows, true);
  return { m, cs: new Commands(m), rows };
}

/** Gmail is told the next command, as the runner does it. */
function tell(cs: Commands): Command {
  const [c, ids] = cs.next(always)!;
  cs.start(c, ids);
  cs.told(c);
  return c;
}

describe('a command', () => {
  it('is for the conversations it would change, and is on screen at once', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    expect(c.ids).toEqual(['t1', 't2']);
    expect(c.state).toBe('queued');
    expect(m.list(INBOX)).toEqual(['t3']);
  });

  it('leaves out conversations it would not change, and is nothing when it changes none', () => {
    const { cs } = setup();
    expect(cs.add({ type: 'label', label: 'A', on: true }, ['t1', 't3'])!.ids).toEqual(['t3']);
    expect(cs.add({ type: 'label', label: 'A', on: true }, ['t1'])).toBeNull();
    expect(cs.add(ARCHIVE, ['nowhere'])).toBeNull();
  });

  it('is done when Gmail says so', () => {
    const { cs } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    expect(c.state).toBe('sent');
    expect(c.asked).toEqual(['t1']);
    cs.acked(c);
    expect(c.state).toBe('done');
    expect(cs.open()).toEqual([]);
  });

  it('is done without Gmail when Gmail already has it that way', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    // Archived somewhere else meanwhile: the inbox no longer has it.
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    const [next, ids] = cs.next(always)!;
    expect(next).toBe(c);
    expect(ids).toEqual([]);
    cs.skip(c);
    expect(c.state).toBe('done');
  });
  it('is told to Gmail all the same when Gmail was to make that change by itself and no look has shown that it did', () => {
    const { m, cs } = setup();
    // The key is pressed while the email is on its way to the reader, still unread on screen.
    const c = cs.add({ type: 'read', on: true }, ['t1'])!;
    // Gmail shows the email: it marks it read by itself, as a rule.
    m.byGmail('t1', { type: 'read', on: true });
    expect(cs.next(always)).toEqual([c, ['t1'], []]);
  });
});

describe('a change Gmail was never told, and the mail itself, opened by its id for another one, says that it is that way already', () => {
  // (Deleted elsewhere, then a new reply brought it back: its head still says "Trash", and the user deletes it.)
  const cases: [string, Op, Partial<Facts>, Partial<Facts>][] = [
    ['archive', ARCHIVE, {}, { inbox: false, trash: false }],
    ['delete', { type: 'trash' }, {}, { inbox: false, trash: true }],
    ['label', { type: 'label', label: 'B', on: true }, {}, { labels: ['A', 'B'] }],
    ['label off', { type: 'label', label: 'A', on: false }, {}, { labels: [] }],
    ['back to the inbox', { type: 'inbox', from: 'archive' }, { inbox: false }, { inbox: true, trash: false }],
  ];
  for (const [name, op, was, says] of cases) {
    it(`is told all the same, for what its head says can be old: ${name}`, () => {
      const { m, cs, rows } = setup();
      const mine: Facts = { ...rows[0]!, ...was };
      m.observe('search:x', m.tick(), [mine], false, true);
      const read = cs.add({ type: 'read', on: true }, ['t1'])!;
      const c = cs.add(op, ['t1'])!;
      expect(cs.next(always)![0]).toBe(read);
      cs.start(read, ['t1']);
      cs.peeked('t1');
      cs.evidence(m.observe(byId(['t1']), m.tick(), [{ ...mine, ...says }], false, true));
      cs.told(read);
      cs.acked(read);
      expect(cs.next(always)).toEqual([c, ['t1'], []]);
      expect(c.state).toBe('queued');
      cs.start(c, ['t1']);
      cs.told(c);
      cs.acked(c);
      expect(c.state).toBe('done');
      // And z takes it back in Gmail too.
      const z = cs.undo()!;
      expect(cs.next(always)).toEqual([z, ['t1'], []]);
    });
  }
});

describe('one conversation, one command at a time', () => {
  it('the next command for the same conversation waits until the one before is over', () => {
    const { cs } = setup();
    const label = cs.add({ type: 'label', label: 'B', on: true }, ['t1'])!;
    const archive = cs.add(ARCHIVE, ['t1'])!;
    expect(tell(cs)).toBe(label);
    expect(cs.next(always)).toBeUndefined();
    cs.acked(label);
    expect(cs.next(always)![0]).toBe(archive);
  });

  it('commands for other conversations do not wait', () => {
    const { cs } = setup();
    const one = cs.add(ARCHIVE, ['t1'])!;
    const two = cs.add(ARCHIVE, ['t2'])!;
    expect(tell(cs)).toBe(one);
    expect(cs.next(always)![0]).toBe(two);
  });

  it('a command that cannot go now holds back only the later ones for its conversations', () => {
    const { cs } = setup();
    const one = cs.add(ARCHIVE, ['t1'])!;
    const again = cs.add({ type: 'inbox', from: 'archive' }, ['t1'], one.id)!;
    const other = cs.add(ARCHIVE, ['t3'])!;
    const [c] = cs.next((x, ids) => (x === one ? [] : ids))!;
    expect(c).toBe(other);
    expect(again.state).toBe('queued');
  });
});

describe('z', () => {
  it('a command Gmail never heard of is simply dropped', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    expect(cs.undo()).toBe(c);
    expect(c.state).toBe('cancelled');
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    expect(cs.next(always)).toBeUndefined();
  });

  it('a command Gmail was told gets the opposite one behind it', () => {
    const { m, cs } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    const back = cs.undo()!;
    expect(back.op).toEqual({ type: 'inbox', from: 'archive' });
    expect(back.undoes).toBe(c.id);
    expect(c.undoneBy).toBe(back.id);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    // It waits for the one it takes back.
    expect(cs.next(always)).toBeUndefined();
    cs.acked(c);
    expect(cs.next(always)![0]).toBe(back);
  });

  it('takes back the last change first, then the one before, and an undo is not undone', () => {
    const { m, cs } = setup();
    cs.add(ARCHIVE, ['t1']);
    cs.add(ARCHIVE, ['t2']);
    cs.acked(tell(cs));
    cs.acked(tell(cs));
    expect(cs.undo()!.ids).toEqual(['t2']);
    expect(cs.undo()!.ids).toEqual(['t1']);
    expect(cs.undo()).toBeNull();
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });
});

describe('when Gmail does not do it', () => {
  it('a row that contradicts the command sends it round once more', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    cs.evidence(m.observe(INBOX, m.tick(), rows, true));
    expect(c.state).toBe('queued');
    expect(c.tries).toBe(1);
    // Still shown as archived: the user asked for it, and it is being tried again.
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it(`after ${MAX_TRIES} tries it is given up: the mail shows as Gmail has it, and the failure is kept for the notice`, () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    for (let i = 0; i < MAX_TRIES; i++) {
      tell(cs);
      cs.evidence(m.observe(INBOX, m.tick(), rows, true));
    }
    expect(cs.failures.map((c) => c.state)).toEqual(['failed']);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    expect(cs.next(always)).toBeUndefined();
    // z has nothing of it to take back.
    expect(cs.undo()).toBeNull();
  });

  it('is done by proof alone when Gmail says nothing: each of its conversations seen as it left them', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1', 't2']);
    const c = tell(cs);
    cs.check(c);
    expect(c.state).toBe('checking');
    cs.evidence(m.observe(INBOX, m.tick(), [rows[2]!], true));
    expect(c.state).toBe('done');
  });

  it('told and not answered, it can be settled while an email is up: by a look where that tells, else by telling Gmail once more, but for the last time', () => {
    const { cs } = setup();
    const [archive, star] = [cs.add(ARCHIVE, ['t1'])!, cs.add({ type: 'star', on: true }, ['t2'])!];
    for (const c of [tell(cs), tell(cs)]) expect(cs.unanswered().some((x) => x.c === c)).toBe(false), cs.check(c);
    expect(cs.unanswered()).toEqual([
      { c: archive, ids: ['t1'], look: true },
      { c: star, ids: ['t2'], look: false },
    ]);
    cs.retry(star);
    expect(cs.unanswered().map((x) => x.c)).toEqual([archive]);
    // (Told as often as it is, it would be given up with nobody having looked.)
    expect(tell(cs)).toBe(star);
    cs.check(star);
    expect([star.tries, cs.unanswered().map((x) => x.c)]).toEqual([MAX_TRIES, [archive]]);
    // What the user did with Gmail itself is not told again either.
    const theirs = cs.enter({ type: 'star', on: true }, ['t3'], { hand: -1 });
    cs.check(theirs);
    expect(cs.unanswered().map((x) => x.c)).toEqual([archive]);
  });

  it('one conversation done and one not: only the one that is not is told again', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1', 't2']);
    tell(cs);
    cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true));
    const [c, ids] = cs.next(always)!;
    expect(c.tries).toBe(1);
    expect(ids).toEqual(['t2']);
  });

  it('a command the user took back meanwhile is not tried again', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    const back = cs.undo()!;
    cs.evidence(m.observe(INBOX, m.tick(), rows, true));
    expect(c.state).toBe('failed');
    expect(cs.failures).toEqual([]);
    // And there is nothing left to take back at Gmail's.
    const [next, ids] = cs.next(always)!;
    expect(next).toBe(back);
    expect(ids).toEqual([]);
  });

  it('a command Gmail could not be told goes back in the queue after a fresh read', () => {
    const { cs } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    cs.start(c, ['t1']);
    cs.check(c);
    expect(cs.next(always)).toBeUndefined();
    cs.recheck();
    expect(c.state).toBe('queued');
  });

  it('a last try that Gmail refused because it had made the change on the try before, without a word: the inbox read whole shows it, and nothing is given up', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    cs.check(c);
    // The inbox could not be read whole, and the mail could not be looked at by itself: once more, and Gmail cannot find it.
    cs.distrust(['t1']);
    const [again, ids] = cs.next(always)!;
    expect(again).toBe(c);
    cs.start(c, ids);
    cs.check(c);
    expect(c.tries).toBe(MAX_TRIES);
    cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true, true));
    cs.recheck();
    expect(c.state).toBe('done');
    expect(cs.failures).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
  });

  it('z on a command Gmail could not be told, and the read after it did not show the mail: the z is dropped, not called done', () => {
    const { m, cs, rows } = setup();
    // t1 was deleted somewhere else, and nothing has shown it: here it is still in the inbox.
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    cs.start(c, ['t1', 't2']);
    cs.check(c);
    const back = cs.undo()!;
    // The read was cut short: it has t3 only, and does not say that this is all.
    cs.evidence(m.observe(INBOX, m.tick(), rows.slice(2), false, true));
    cs.recheck();
    expect(c.state).toBe('failed');
    const [next, ids] = cs.next(always)!;
    expect(next).toBe(back);
    expect(ids).toEqual([]);
    cs.skip(back);
    // Gmail was told neither, so there is nothing to take back, and nobody knows that t1 is in the inbox.
    expect(back.state).toBe('cancelled');
    expect(cs.failures).toEqual([]);
    expect(cs.open()).toEqual([]);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('z on a command Gmail could not be told leaves mail alone that turned out to be deleted somewhere else', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    cs.start(c, ['t1', 't2']);
    const back = cs.undo()!;
    // Gmail looked for them by their ids, and t1 is in Trash.
    cs.evidence(m.observe(byId(['t1', 't2']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }, { ...rows[1]!, trash: false }], false, true));
    cs.check(c);
    cs.recheck();
    expect(c.state).toBe('failed');
    expect(cs.next(always)).toEqual([back, [], []]);
    cs.skip(back);
    expect(back.state).toBe('cancelled');
    expect(m.shown('t1')).toMatchObject({ inbox: false, trash: true });
  });

  it('so does z while that command waits for another try', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    cs.start(c, ['t1', 't2']);
    cs.evidence(m.observe(byId(['t1', 't2']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }, { ...rows[1]!, trash: false }], false, true));
    cs.check(c);
    cs.recheck();
    expect(c).toMatchObject({ state: 'queued', tries: 1 });
    expect(cs.undo()).toBe(c);
    expect(c.state).toBe('cancelled');
    expect(cs.open()).toEqual([]);
  });

  it('told as often as it is and not answered, it is not given up for all of its mail by a look at one: the others are looked at first', () => {
    const { m, cs, rows } = setup();
    const TRASH: Op = { type: 'trash' };
    const look = (id: ThreadId, inTrash: boolean) => cs.evidence(m.observe(byId([id]), m.tick(), [{ ...rows.find((f) => f.id === id)!, inbox: !inTrash, trash: inTrash }], false, true));
    const c = cs.add(TRASH, ['t1', 't2', 't3'])!;
    // The first time it is told once more as soon as one is seen otherwise.
    tell(cs);
    cs.check(c);
    look('t1', false);
    expect(c.state).toBe('queued');
    tell(cs);
    cs.check(c);
    look('t1', false);
    expect([c.state, cs.unproven(), cs.failures]).toEqual(['checking', ['t1', 't2', 't3'], []]);
    look('t2', true);
    expect(c.state).toBe('checking');
    look('t3', true);
    // Done for the two that Gmail deleted, and said to have failed for the one alone.
    expect([c.state, c.ids, c.missed, cs.failures.map((f) => f.ids)]).toEqual(['done', ['t2', 't3'], ['t1'], [['t1']]]);
    expect([m.shown('t1')!.trash, m.shown('t2')!.trash, m.shown('t3')!.trash]).toEqual([false, true, true]);
    // z is about those two.
    expect(cs.undo()!.ids).toEqual(['t2', 't3']);
  });

  it('and where a look at the others shows nothing, it is given up in the end', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    tell(cs);
    cs.check(c);
    cs.distrust(['t1', 't2']);
    tell(cs);
    cs.check(c);
    cs.evidence(m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, trash: false }], false, true));
    expect(c.state).toBe('checking');
    cs.distrust(['t1', 't2']);
    expect([c.state, cs.failures.map((f) => f.ids)]).toEqual(['failed', [['t1', 't2']]]);
  });

  it('z on a command Gmail was told once and refused the second time is told to Gmail: it made the change the first time', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1', 't2']);
    const c = tell(cs);
    cs.check(c);
    cs.distrust(['t1', 't2']);
    const [again, ids] = cs.next(always)!;
    expect(again).toBe(c);
    cs.start(c, ids);
    cs.check(c);
    const back = cs.undo()!;
    // A look shows t1 out of the inbox, and leaves t2 out.
    cs.evidence(m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: false }], false, true));
    cs.recheck();
    // (Told once, it may be made: it is not given up before a look at t2 itself could tell.)
    expect(c.state).toBe('checking');
    expect(cs.unproven()).toEqual(['t2']);
    cs.recheck(['t1', 't2']);
    expect(c.state).toBe('failed');
    expect(cs.next(always)).toEqual([back, ['t1', 't2'], []]);
  });

  it('z on a command Gmail was told and did not carry out is done without Gmail: a row has shown the mail in the inbox', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    tell(cs);
    const back = cs.undo()!;
    cs.evidence(m.observe(INBOX, m.tick(), rows, true));
    const [next, ids] = cs.next(always)!;
    expect(next).toBe(back);
    expect(ids).toEqual([]);
    cs.skip(back);
    expect(back.state).toBe('done');
  });

  /** Marked read somewhere else with nothing to show it, t1 is marked read and at once unread here, and Gmail refuses the first of the two. */
  function refusedThenOpposite(ids: string[]) {
    const s = setup();
    const read = s.cs.add({ type: 'read', on: true }, ids)!;
    const unread = s.cs.add({ type: 'read', on: false }, ids)!;
    for (let i = 0; i < MAX_TRIES; i++) {
      const [c, asked] = s.cs.next(always)!;
      expect(c).toBe(read);
      s.cs.start(c, asked);
      s.cs.check(c);
      // The read after it was cut short: it has t3 only, and does not say that this is all.
      s.cs.evidence(s.m.observe(INBOX, s.m.tick(), s.rows.slice(2), false, true));
      s.cs.recheck();
    }
    expect(read.state).toBe('failed');
    return { ...s, unread };
  }

  it('the opposite change behind a command Gmail refused is told to Gmail, though the mail is that way already as last seen: nothing has shown it since the key', () => {
    const { m, cs, unread } = refusedThenOpposite(['t1']);
    expect(m.believed('t1')!.unread).toBe(true);
    expect(cs.next(always)).toEqual([unread, ['t1'], []]);
    cs.start(unread, ['t1']);
    cs.told(unread);
    cs.acked(unread);
    expect(unread.state).toBe('done');
  });

  it('that opposite change is done without Gmail once a row has shown the mail that way since the key', () => {
    const { m, cs, rows, unread } = refusedThenOpposite(['t1']);
    m.observe(INBOX, m.tick(), rows.slice(0, 1), false, true);
    expect(cs.next(always)).toEqual([unread, [], []]);
  });

  it('the inbox read whole without the mail does not say whether it is read: that opposite change is told all the same', () => {
    const { m, cs, rows, unread } = refusedThenOpposite(['t1']);
    m.observe(INBOX, m.tick(), rows.slice(1), true, true);
    expect(cs.next(always)).toEqual([unread, ['t1'], []]);
  });

  it('that opposite change is told also where a look showed the mail that way after the key, but before Gmail refused: by then it was changed elsewhere', () => {
    const { m, cs, rows } = setup();
    const on: Op = { type: 'label', label: 'B', on: true };
    const give = cs.add(on, ['t1'])!;
    const take = cs.add({ ...on, on: false }, ['t1'])!;
    for (let i = 0; i < MAX_TRIES; i++) {
      // It has no B, says a look. Then it is given B on another device, and Gmail refuses to put it on.
      m.observe(byId(['t1']), m.tick(), rows.slice(0, 1), false, true);
      const [c, asked] = cs.next(always)!;
      expect(c).toBe(give);
      cs.start(c, asked);
      if (cs.refused(c)) break;
      cs.evidence(m.observe(INBOX, m.tick(), rows.slice(2), false, true));
      cs.recheck();
    }
    expect([give.state, cs.next(always)]).toEqual(['failed', [take, ['t1'], []]]);
    // A row of it from now on tells. (What it says of itself, opened by its id, can be old.)
    m.observe(byId(['t1']), m.tick(), rows.slice(0, 1), false, true);
    expect(cs.next(always)).toEqual([take, ['t1'], []]);
    m.observe(INBOX, m.tick(), rows.slice(0, 1), false, true);
    expect(cs.next(always)).toEqual([take, [], []]);
  });

  it('that opposite change comes to an end when Gmail refuses it too and no read ever shows the mail: it is given up, not called done', () => {
    const { m, cs, rows, unread } = refusedThenOpposite(['t1']);
    for (let i = 0; i < MAX_TRIES; i++) {
      const [c, asked] = cs.next(always)!;
      expect(c).toBe(unread);
      cs.start(c, asked);
      cs.check(c);
      cs.evidence(m.observe(INBOX, m.tick(), rows.slice(2), false, true));
      cs.recheck();
    }
    expect(unread.state).toBe('failed');
    expect(cs.failures.at(-1)).toBe(unread);
    expect(cs.open()).toEqual([]);
  });

  it('an archive behind a z Gmail refused is done without Gmail when the inbox, read whole since the key, still does not have the mail', () => {
    const { m, cs, rows } = setup();
    cs.add(ARCHIVE, ['t1']);
    cs.acked(tell(cs));
    m.observe(INBOX, m.tick(), rows.slice(1), true, true);
    const back = cs.undo()!;
    const again = cs.add(ARCHIVE, ['t1'])!;
    for (let i = 0; i < MAX_TRIES; i++) {
      const [c, asked] = cs.next(always)!;
      expect(c).toBe(back);
      cs.start(c, asked);
      cs.check(c);
      cs.evidence(m.observe(INBOX, m.tick(), rows.slice(2), false, true));
      cs.recheck();
    }
    expect(cs.next(always)).toEqual([again, ['t1'], []]);
    m.observe(INBOX, m.tick(), rows.slice(1), true, true);
    expect(cs.next(always)).toEqual([again, [], []]);
  });
});

describe('when no look can tell what Gmail did', () => {
  const READ: Op = { type: 'read', on: true };
  const UNREAD: Op = { type: 'read', on: false };
  /** Gmail is told the next command and says nothing, and its conversation is in no list that would show it: it was looked at by itself, to no avail. */
  function unseen(cs: Commands): Command {
    const c = tell(cs);
    cs.check(c);
    cs.distrust(c.ids);
    return c;
  }

  it('the command goes round once more: Gmail is told again', () => {
    const { m, cs } = setup();
    cs.add(READ, ['t1']);
    const c = unseen(cs);
    expect(c).toMatchObject({ state: 'queued', tries: 1 });
    // Still shown as read: the user asked for it, and it is being tried again.
    expect(m.shown('t1')!.unread).toBe(false);
    expect(cs.next(always)).toEqual([c, ['t1'], []]);
  });

  it('given up, it leaves its conversation in doubt: the mail shows as it was last seen, and the failure is kept for the notice', () => {
    const { m, cs } = setup();
    cs.add(READ, ['t1']);
    unseen(cs);
    const c = unseen(cs);
    expect(c).toMatchObject({ state: 'failed', tries: MAX_TRIES });
    expect(cs.failures).toEqual([c]);
    expect(m.shown('t1')!.unread).toBe(true);
    expect(m.doubted('t1', READ)).toBe(true);
  });

  it('z before it is over: what takes it back is told to Gmail all the same, not called done on the strength of what was last seen', () => {
    const { m, cs } = setup();
    cs.add(READ, ['t1']);
    const c = tell(cs);
    cs.check(c);
    const back = cs.undo()!;
    expect(back.op).toEqual(UNREAD);
    cs.distrust(['t1']);
    expect(c.state).toBe('failed');
    expect(cs.failures).toEqual([]);
    // Gmail may have marked it read: it is told to mark it unread, though that changes nothing as far as we know.
    expect(m.believed('t1')!.unread).toBe(true);
    expect(cs.next(always)).toEqual([back, ['t1'], []]);
  });

  it('z while it waits for another try: the opposite change joins the queue, and Gmail is told', () => {
    const { m, cs } = setup();
    cs.add(READ, ['t1']);
    const c = unseen(cs);
    const back = cs.undo()!;
    expect(c.state).toBe('cancelled');
    expect(back).toMatchObject({ op: UNREAD, ids: ['t1'], undoes: c.id });
    expect(c.undoneBy).toBe(back.id);
    expect(m.shown('t1')!.unread).toBe(true);
    expect(cs.next(always)).toEqual([back, ['t1'], []]);
  });

  it('"mark as unread" that Gmail was told of is over for an email the user has read since: it stays read, and Gmail is told again about the others alone', () => {
    for (const when of ['sent', 'checking', 'queued'] as const) {
      const { m, cs } = setup();
      m.byGmail('t1', READ);
      m.byGmail('t2', READ);
      cs.add(UNREAD, ['t1', 't2']);
      const c = when === 'queued' ? unseen(cs) : tell(cs);
      if (when === 'checking') cs.check(c);
      expect(c.state).toBe(when);
      // As the runner does it for an email that is up.
      cs.reads('t1');
      m.byGmail('t1', READ);
      expect(['t1', 't2'].map((id) => m.shown(id)!.unread), when).toEqual([false, true]);
      if (when !== 'queued') cs.check(c), cs.distrust([], true);
      expect(cs.next(always), when).toEqual([c, ['t2'], []]);
      cs.start(c, ['t2']);
      cs.told(c);
      cs.acked(c);
      expect([c.state, ...['t1', 't2'].map((id) => m.shown(id)!.unread)], when).toEqual(['done', false, true]);
      // And z has only that one to take back.
      expect(cs.undo()!.ids, when).toEqual(['t2']);
    }
  });

  it('read since, and it was for that email alone: it is over with the next look, and Gmail is not told again', () => {
    const { m, cs, rows } = setup();
    m.byGmail('t1', READ);
    cs.add(UNREAD, ['t1']);
    const c = tell(cs);
    cs.check(c);
    cs.reads('t1');
    m.byGmail('t1', READ);
    // (Deleted somewhere else, it is in the inbox no more: no row says whether it is read.)
    cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true, true));
    cs.recheck();
    cs.distrust([], true);
    expect([c.state, m.shown('t1')!.unread, cs.next(always)]).toEqual(['done', false, undefined]);
  });

  it('"mark as unread" that Gmail never heard of comes after the reading: it still goes', () => {
    const { m, cs } = setup();
    m.byGmail('t1', READ);
    const c = cs.add(UNREAD, ['t1'])!;
    cs.reads('t1');
    m.byGmail('t1', READ);
    expect(m.shown('t1')!.unread).toBe(true);
    expect(cs.next(always)).toEqual([c, ['t1'], []]);
  });

  it("a key of the user's is still only for what it would change on screen", () => {
    const { m, cs } = setup();
    cs.add(READ, ['t1']);
    unseen(cs);
    unseen(cs);
    expect(m.doubted('t1', UNREAD)).toBe(true);
    expect(cs.add(UNREAD, ['t1'])).toBeNull();
    // What would change it is told as ever.
    const c = cs.add(READ, ['t1'])!;
    expect(cs.next(always)).toEqual([c, ['t1'], []]);
  });
});

describe('a star Gmail was told of and said nothing about, and could not be told of once more', () => {
  const STAR: Op = { type: 'star', on: true };
  /** Gmail has that star: told again there was nothing left to press. */
  function refusedAgain() {
    const { m, cs, rows } = setup();
    const c = cs.add(STAR, ['t1'])!;
    tell(cs);
    cs.check(c);
    cs.distrust([], true);
    const [, ids] = cs.next(always)!;
    cs.start(c, ids);
    cs.refused(c);
    expect(c).toMatchObject({ state: 'checking', told: false, tries: MAX_TRIES });
    return { m, cs, c, rows };
  }

  it('is not given up for a look at other mail, nor for a read that does not show its mail: once a row shows the star it is done', () => {
    const { m, cs, c, rows } = refusedAgain();
    cs.evidence(m.observe(byId(['t2']), m.tick(), [rows[1]!], false));
    expect(cs.recheck(['t2'])).toBe(true);
    cs.evidence(m.observe(INBOX, m.tick(), [], false));
    expect(cs.recheck([], true)).toBe(true);
    expect([c.state, m.shown('t1')!.starred]).toEqual(['checking', true]);
    cs.evidence(m.observe(INBOX, m.tick(), [{ ...rows[0]!, starred: true }], false));
    expect(cs.recheck([], true)).toBe(false);
    expect([c.state, cs.failures]).toEqual(['done', []]);
  });

  it('is given up at once where a row shows its mail without it', () => {
    const { m, cs, c, rows } = refusedAgain();
    cs.evidence(m.observe(INBOX, m.tick(), [rows[0]!], false));
    expect(cs.recheck([], true)).toBe(false);
    expect([c.state, cs.failures]).toEqual(['failed', [c]]);
  });

  it('comes to an end where no read ever shows its mail', () => {
    const { cs, c } = refusedAgain();
    for (let i = 1; i < MAX_READS; i++) expect(cs.recheck([], true), `read ${i}`).toBe(true);
    expect(cs.recheck([], true)).toBe(false);
    expect([c.state, cs.failures]).toEqual(['failed', [c]]);
  });

  it('and where all of the inbox was read without it', () => {
    const { m, cs, c, rows } = refusedAgain();
    cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true));
    expect(cs.recheck([], true)).toBe(false);
    expect([c.state, cs.failures]).toEqual(['failed', [c]]);
  });
});

describe('a command that goes in parts', () => {
  /** Gmail is told about one conversation at a time. */
  const one = (_c: Command, ids: ThreadId[]) => ids.slice(0, 1);
  function part(cs: Commands): [Command, ThreadId[]] {
    const [c, ids, later] = cs.next(one)!;
    cs.start(c, ids, later);
    cs.told(c);
    return [c, ids];
  }

  it('the next part goes once Gmail has made the one before, and the mail is changed on screen all along', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2', 't3'])!;
    for (const id of ['t1', 't2', 't3']) {
      expect(part(cs)).toEqual([c, [id]]);
      // What Gmail was not told about yet is not taken for told.
      expect(['t1', 't2', 't3'].filter((t) => !m.believed(t)!.inbox)).toEqual(['t1', 't2', 't3'].slice(0, Number(id[1])));
      expect(m.list(INBOX)).toEqual([]);
      expect(cs.next(one)).toBeUndefined();
      cs.acked(c);
    }
    expect(c.state).toBe('done');
    expect(c.tries).toBe(1);
  });

  it('z in the middle of it: Gmail is never told about the rest, and what it was told is taken back', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2', 't3'])!;
    part(cs);
    cs.acked(c);
    part(cs);
    const back = cs.undo()!;
    expect(back.ids).toEqual(['t1', 't2']);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
    cs.acked(c);
    expect(c.state).toBe('done');
    expect(cs.next(always)).toEqual([back, ['t1', 't2'], []]);
  });

  it('mail that was that way already is not called done by an answer about the rest: back in the inbox meanwhile, it is archived after all', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    // The user deletes the first with Gmail's own button, before Gmail is told of the archive.
    cs.acked(adopt(cs, m, { cmd: -1, op: { type: 'trash' }, ids: ['t1'] }));
    const [next, ids, later] = cs.next(always)!;
    expect([next, ids, later]).toEqual([c, ['t2'], ['t1']]);
    cs.start(c, ids, later);
    // And takes that back with Gmail's Undo while the rest is on its way.
    cs.acked(adopt(cs, m, { cmd: -2, op: { type: 'inbox', from: 'trash' }, ids: ['t1'], takes: -1 }));
    cs.told(c);
    cs.acked(c);
    expect([c.state, c.proven]).toEqual(['queued', ['t2']]);
    expect(cs.next(always)).toEqual([c, ['t1'], []]);
  });

  it('with nothing left to do for it that one is done without Gmail, and z while the rest is on its way leaves it where it was put', () => {
    for (const z of [false, true]) {
      const { m, cs, rows } = setup();
      const c = cs.add(ARCHIVE, ['t1', 't2'])!;
      // (Archived on the phone.)
      cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true, true));
      const [, ids, later] = cs.next(always)!;
      cs.start(c, ids, later);
      cs.told(c);
      const back = z ? cs.undo() : null;
      cs.acked(c);
      if (z) expect([back!.ids, c.state, m.shown('t1')!.inbox]).toEqual([['t2'], 'done', false]);
      else expect(cs.next(always)).toEqual([c, [], []]);
    }
  });

  it('z on a second try takes back also what the first may have done, and is not told of again', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    cs.start(c, ['t1', 't2']);
    cs.told(c);
    cs.check(c);
    // Gmail has not done it for the second. Of the first no look says anything.
    cs.evidence(m.observe(INBOX, m.tick(), [rows[1]!], false, true));
    expect(c.state).toBe('queued');
    const [, ids, later] = cs.next((_, all) => all.filter((id) => id === 't2'))!;
    expect([ids, later]).toEqual([['t2'], ['t1']]);
    cs.start(c, ids, later);
    cs.told(c);
    expect(cs.undo()!.ids).toEqual(['t1', 't2']);
    expect(m.list(INBOX)).toEqual(['t1', 't2', 't3']);
  });

  it('what cannot be done for one conversation is given up for that one: the others stay changed, the notice is about the one, and z takes the others back', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1', 't2'])!;
    part(cs);
    cs.acked(c);
    for (let n = 0; n < MAX_TRIES; n++) {
      const [, ids, later] = cs.next(one)!;
      expect(ids).toEqual(['t2']);
      cs.start(c, ids, later);
      expect(cs.refused(c)).toBe(false);
      cs.evidence(m.observe(INBOX, m.tick(), rows.slice(1), true, true));
      cs.recheck();
    }
    expect(c).toMatchObject({ state: 'done', ids: ['t1'], missed: ['t2'] });
    expect(m.list(INBOX)).toEqual(['t2', 't3']);
    expect(cs.failures.map((f) => [f.id, f.ids])).toEqual([[c.id, ['t2']]]);
    expect(cs.undo()!.ids).toEqual(['t1']);
  });

  it('a label refused, and the look made for it showed that it is that way already: it is over, and nothing has to be read for it', () => {
    const { m, cs, rows } = setup();
    const c = cs.add({ type: 'label', label: 'B', on: true }, ['t1'])!;
    const [, ids] = cs.next(one)!;
    cs.start(c, ids);
    cs.evidence(m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, labels: ['A', 'B'] }], false, true));
    expect(cs.refused(c)).toBe(true);
    expect(cs.next(one)).toEqual([c, [], []]);
  });

  it('a delete refused, and the look made for it had the mail in Trash: that can be old, so it is asked for once more, and only the inbox can say that it is over', () => {
    for (const op of [{ type: 'trash' }, ARCHIVE] as const) {
      const { m, cs, rows } = setup();
      const c = cs.add(op, ['t1'])!;
      const [, ids] = cs.next(one)!;
      cs.start(c, ids);
      cs.evidence(m.observe(byId(['t1']), m.tick(), [{ ...rows[0]!, inbox: false, trash: true }], false, true));
      expect([cs.refused(c), c.state], op.type).toEqual([false, 'checking']);
      m.observe(INBOX, m.tick(), rows.slice(1), true, true);
      cs.recheck();
      // (That it is not in the inbox is all an archive wants. It does not say that the mail is in Trash.)
      expect(c.state, op.type).toBe(op.type === 'archive' ? 'done' : 'queued');
    }
  });
});

describe('mail opened behind our list', () => {
  const UNREAD: Op = { type: 'read', on: false };
  const READ: Op = { type: 'read', on: true };
  /** The last command of all. */
  const last = (cs: Commands) => cs.open().at(-1);

  it('that was unread shows unread all along, and is made unread again before anything else that waits for it', () => {
    const { m, cs } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    cs.peeked('t1');
    expect(m.believed('t1')!.unread).toBe(false);
    expect(cs.owes()).toBe(true);
    cs.mend();
    expect(cs.owes()).toBe(false);
    expect(m.shown('t1')!.unread).toBe(true);
    const [mend, ids] = cs.next(always)!;
    expect(mend).toMatchObject({ op: UNREAD, mends: 'unread' });
    expect(ids).toEqual(['t1']);
    cs.start(mend, ids);
    cs.told(mend);
    cs.acked(mend);
    expect(cs.next(always)![0]).toBe(c);
  });

  it('that was read owes nothing', () => {
    const { m, cs } = setup();
    m.byGmail('t1', READ);
    cs.peeked('t1');
    expect(cs.owes()).toBe(false);
  });

  describe('and the user had marked it unread before that, and Gmail had not answered yet', () => {
    /** Told, and silence. Then it is opened for another change that Gmail was asked for before, and its row says that it is read. */
    function spoiled(more: ThreadId[] = [], before = (_: Commands): void => {}) {
      const s = setup();
      const { m, cs } = s;
      const rows = s.rows.map((f) => ({ ...f, unread: false }));
      m.observe(INBOX, m.tick(), rows, true, true);
      const c = cs.add(UNREAD, ['t1', ...more])!;
      tell(cs);
      cs.check(c);
      before(cs);
      cs.peeked('t1');
      return { m, cs, rows, c };
    }

    it('it is done once the mail is unread again, and not on the word of a row that shows it read', () => {
      for (const says of ['silent', 'acked'] as const) {
        const { m, cs, rows, c } = spoiled();
        cs.mend();
        if (says === 'acked') cs.acked(c);
        cs.evidence(m.observe(INBOX, m.tick(), rows, true, true));
        cs.distrust([], true);
        expect([c.state, m.shown('t1')!.unread], says).toEqual(['checking', true]);
        const mend = tell(cs);
        expect(mend).toMatchObject({ op: UNREAD, mends: 'unread' });
        expect(cs.owes()).toBe(false);
        cs.acked(mend);
        expect([c.state, cs.owes()], says).toEqual(['checking', true]);
        cs.mend();
        expect([c.state, cs.owes(), cs.open()], says).toEqual(['done', false, []]);
      }
    });

    it('it holds up nothing that makes the mail unread again once Gmail has answered', () => {
      // (Random use, "17,paged": the mail came up once more behind our list right after Gmail was told, and Gmail's notice
      // came after that. It counted as not answered for good, and nothing went to that mail any more.)
      const { m, cs, rows } = setup();
      m.observe(INBOX, m.tick(), rows.map((f) => ({ ...f, unread: false })), true, true);
      const c = cs.add(UNREAD, ['t1'])!;
      tell(cs);
      cs.peeked('t1');
      cs.mend();
      expect(cs.next(always)).toBeUndefined();
      cs.acked(c);
      const mend = tell(cs);
      expect(mend).toMatchObject({ op: UNREAD, mends: 'unread' });
      cs.acked(mend);
      cs.mend();
      expect([c.state, cs.open()]).toEqual(['done', []]);
    });

    it('it goes once more where the mail could not be made unread again', () => {
      const { m, cs, rows, c } = spoiled();
      cs.mend();
      cs.evidence(m.observe(INBOX, m.tick(), rows, true, true));
      for (let i = 0; i < MEND_TRIES; i++) {
        tell(cs);
        cs.evidence(m.observe(INBOX, m.tick(), rows, true, true));
      }
      cs.mend();
      expect([c.state, cs.next(always)![0]]).toEqual(['queued', c]);
    });

    it('it is over when the user has marked the mail as read since', () => {
      const { cs, c } = spoiled([], (q) => void q.add(READ, ['t1']));
      expect(cs.owes()).toBe(false);
      const read = tell(cs);
      expect(read.op).toEqual(READ);
      cs.acked(read);
      expect([c.state, cs.owes()]).toEqual(['checking', true]);
      cs.mend();
      expect([c.state, cs.owes(), cs.open()]).toEqual(['done', false, []]);
    });

    it('it is not said to be done when z has taken it back since: nobody saw Gmail make it, and nothing is said of that', () => {
      let z: Command | null = null;
      const { m, cs, c } = spoiled([], (q) => void (z = q.undo()));
      expect(z).toMatchObject({ op: READ, undoes: c.id });
      const back = tell(cs);
      expect(back).toBe(z);
      cs.acked(back);
      cs.mend();
      expect([c.state, back.state, cs.owes(), cs.open(), cs.failures, m.shown('t1')!.unread]).toEqual(['failed', 'done', false, [], [], false]);
    });

    it('what else it was for is judged as ever', () => {
      const { m, cs, rows, c } = spoiled(['t2']);
      cs.mend();
      cs.evidence(m.observe(INBOX, m.tick(), [rows[0]!, { ...rows[1]!, unread: true }, rows[2]!], true, true));
      cs.distrust([], true);
      expect([c.state, c.proven]).toEqual(['checking', ['t2']]);
    });
  });

  it("the user's own change to that, still waiting, decides: only when nothing comes of it the mail is made unread again", () => {
    for (const [end, mends] of [['done', 0], ['cancelled', 1]] as const) {
      const { cs } = setup();
      const c = cs.add(READ, ['t1'])!;
      cs.peeked('t1');
      expect(cs.owes()).toBe(false);
      c.state = end;
      expect(cs.owes()).toBe(true);
      cs.mend();
      expect(cs.open().filter((x) => x.mends)).toHaveLength(mends);
    }
  });

  it('when nothing comes of that one, and the user has pressed another since, the later one decides, and the mail shows as the last key said', () => {
    const { m, cs } = setup();
    const first = cs.add(READ, ['t1'])!;
    cs.peeked('t1');
    cs.add(UNREAD, ['t1']);
    const end = cs.add(READ, ['t1'])!;
    first.state = 'failed';
    cs.mend();
    expect(cs.owes()).toBe(false);
    expect(cs.open().filter((x) => x.mends)).toEqual([]);
    expect(m.shown('t1')!.unread).toBe(false);
    end.state = 'cancelled';
    cs.open().find((x) => x.op.type === 'read' && !x.op.on)!.state = 'cancelled';
    cs.mend();
    expect(cs.open().filter((x) => x.mends)).toHaveLength(1);
  });

  it('once the user reads it, it stays read: nothing is owed any more, and nothing is tried again', () => {
    for (const at of ['owed', 'queued', 'sent', 'checking'] as const) {
      const { cs } = setup();
      cs.peeked('t1');
      if (at !== 'owed') cs.mend();
      const c = last(cs);
      if (at === 'sent' || at === 'checking') tell(cs);
      if (at === 'checking') cs.check(c!);
      expect(c?.state).toBe(at === 'owed' ? undefined : at);
      cs.reads('t1');
      expect(cs.owes()).toBe(false);
      expect(cs.open()).toEqual([]);
    }
  });

  it(`is tried ${MEND_TRIES} times, no notice says that it could not be done, and z does not take it back`, () => {
    const { m, cs, rows } = setup();
    cs.peeked('t1');
    cs.mend();
    const c = last(cs)!;
    expect(cs.undo()).toBeNull();
    for (let n = 1; n <= MEND_TRIES; n++) {
      expect(c.state).toBe('queued');
      tell(cs);
      cs.evidence(m.observe(INBOX, m.tick(), [{ ...rows[0]!, unread: false }, ...rows.slice(1)], true, true));
    }
    expect(c.state).toBe('failed');
    expect(cs.failures).toEqual([]);
  });

  it('goes once more at once where Gmail went off before it could be told, each other time; refused by Gmail a read has to tell', () => {
    const { cs } = setup();
    cs.peeked('t1');
    cs.mend();
    const c = last(cs)!;
    const states = [];
    for (let n = 1; n <= 4; n++) {
      cs.start(c, ['t1']);
      states.push([cs.refused(c, true), c.state, c.tries]);
      if (c.state === 'checking') cs.retry(c);
    }
    expect(states).toEqual([[true, 'queued', 1], [false, 'checking', 2], [true, 'queued', 3], [false, 'checking', 4]]);
    cs.start(c, ['t1']);
    expect([cs.refused(c), c.state]).toEqual([false, 'checking']);
  });
});

describe('a change Gmail went off before it could be told', () => {
  it('goes once more at once, and that is no try of it; the second time a read has to tell', () => {
    const { cs } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    cs.start(c, ['t1']);
    expect([cs.refused(c, true), c.state, c.tries, c.balked]).toEqual([true, 'queued', 0, undefined]);
    cs.start(c, ['t1']);
    expect([cs.refused(c, true), c.state, c.tries]).toEqual([false, 'checking', 1]);
  });

  it('is off where the user took it back meanwhile: Gmail never hears of it', () => {
    const { cs } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    cs.start(c, ['t1']);
    cs.undo();
    expect([cs.refused(c, true), c.state, cs.open()]).toEqual([true, 'cancelled', []]);
  });
});

describe('mail brought back and made unread again in one step, and an Undo of Gmail\'s that may have been for either', () => {
  /** Neither is shown to have been made, and Gmail is told nothing by itself. `stands`: a look since shows the mail back in the inbox, and read. */
  function either(stands: boolean): { back: Command; unread: Command; cs: Commands } {
    const { m, cs, rows } = setup();
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    const back = cs.add({ type: 'inbox', from: 'archive' }, ['t1'])!;
    cs.start(back, ['t1']);
    cs.peeked('t1');
    cs.mend();
    const unread = cs.open().find((c) => c.mends)!;
    cs.start(unread, ['t1']);
    cs.told(back);
    cs.told(unread);
    cs.mayBeUndone([back.id, unread.id]);
    if (stands) cs.evidence(m.observe(INBOX, m.tick(), rows.map((f) => (f.id === 't1' ? { ...f, unread: false } : f)), true));
    for (const c of [back, unread]) if (c.state === 'sent') cs.check(c), cs.retry(c);
    return { back, unread, cs };
  }

  it('is made unread again once more where nobody can say for which: they never asked for that, and nobody has read the mail', () => {
    const { back, unread, cs } = either(false);
    // (Theirs is not made once more, and they are told.)
    expect([back.state, cs.failures]).toEqual(['failed', [back]]);
    expect([unread.state, cs.next(always)?.[0]]).toEqual(['queued', unread]);
    // It is a change like any other of its kind from then on.
    tell(cs);
    cs.check(unread);
    expect(cs.unanswered().map((x) => x.c)).toEqual([unread]);
  });

  it('stays read where it was for that, as the other one stands: that is their own word', () => {
    const { back, unread, cs } = either(true);
    expect([back.state, unread.state, unread.takenBack, cs.failures, cs.open()]).toEqual(['done', 'failed', true, [], []]);
  });
});
