import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING, inView } from './bundles';
import { Commands, MAX_TRIES } from './commands';
import { Mail } from './mail';
import { INBOX, type Command, type Facts, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const always = () => true;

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
    cs.acked(c, true);
    expect(c.state).toBe('done');
    expect(cs.open()).toEqual([]);
  });

  it("Gmail's notice that comes after a look had proven the change still counts: its Undo is for that change", () => {
    const { m, cs } = setup();
    cs.add(ARCHIVE, ['t1']);
    const c = tell(cs);
    // The row leaves Gmail's list before its notice is up.
    cs.evidence(m.left(['t1'], m.tick()));
    expect(c.state).toBe('done');
    expect(c.heard).toBe(false);
    cs.acked(c, false);
    expect(c.heard).toBe(false);
    cs.acked(c, true);
    expect(c.heard).toBe(true);
  });

  it('a change that needed nothing from Gmail has no notice of Gmail to go by', () => {
    const { m, cs, rows } = setup();
    const c = cs.add(ARCHIVE, ['t1'])!;
    m.observe(INBOX, m.tick(), rows.slice(1), true);
    cs.skip(c);
    cs.acked(c, true);
    expect(c.heard).toBe(false);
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
    expect(cs.next(always)).toEqual([c, ['t1']]);
  });
});

describe('one conversation, one command at a time', () => {
  it('the next command for the same conversation waits until the one before is over', () => {
    const { cs } = setup();
    const label = cs.add({ type: 'label', label: 'B', on: true }, ['t1'])!;
    const archive = cs.add(ARCHIVE, ['t1'])!;
    expect(tell(cs)).toBe(label);
    expect(cs.next(always)).toBeUndefined();
    cs.acked(label, true);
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
    const [c] = cs.next((x) => x !== one)!;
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
    cs.acked(c, true);
    expect(cs.next(always)![0]).toBe(back);
  });

  it('takes back the last change first, then the one before, and an undo is not undone', () => {
    const { m, cs } = setup();
    cs.add(ARCHIVE, ['t1']);
    cs.add(ARCHIVE, ['t2']);
    cs.acked(tell(cs), true);
    cs.acked(tell(cs), true);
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
});
