import { describe, expect, it } from 'vitest';
import { NOTICE_FOR } from '../sim/fakeGmail';
import { mail, started, world, type Call, type World } from '../sim/world';
import { LOOKS } from './runner';
import { byId, HOME, INBOX, labelView, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const BACK: Op = { type: 'inbox', from: 'archive' };
const TRASH: Op = { type: 'trash' };
const A = labelView('A');
const five = () => [mail('t1', ['A']), mail('t2', ['A']), mail('t3'), mail('t4', ['A']), mail('t5')];

/** No key gave this command: it makes mail unread again that was opened behind our list. (The tests of 'opened behind our list' are about those; everywhere else they are left out.) */
const mends = (w: World, cmd: number) => !!w.core.commands.get(cmd)?.mends;
/** The requests of one kind made since `from`. */
const made = <T extends Call['type']>(w: World, type: T, from = 0) => w.calls.slice(from).filter((c): c is Extract<Call, { type: T }> => c.type === type && !(c.type === 'act' && mends(w, c.cmd)));
/** What Gmail changed at the user's word. */
const did = (w: World) => w.gmail.did.filter((d) => !mends(w, d.cmd));
const inboxOf = (w: World) => w.gmail.query(INBOX).map((f) => f.id);
/** Time passes until that is so. */
const until = (w: World, so: () => boolean) => {
  for (let n = 0; !so(); n++) {
    if (n > 3000) throw new Error('that never came to be');
    w.sched.advance(10);
  }
};

describe('whoever waits for it to have nothing to do', () => {
  it('is told in the very step in which that is so, and once', () => {
    const w = started(five());
    const told: string[] = [];
    w.core.update(() => w.core.move(0));
    w.core.act({ type: 'archive' });
    expect(w.runner.idle()).toBe(false);
    w.runner.whenIdle(() => told.push('first'));
    w.runner.whenIdle(() => told.push('taken back'))();
    let at = 0;
    w.runner.whenIdle(() => (at = w.sched.now));
    while (!w.runner.idle()) w.sched.advance(1);
    expect([told, at]).toEqual([['first'], w.sched.now]);
    w.core.move(1);
    w.sched.drain();
    expect(told).toEqual(['first']);
  });

  it('waits on where another has given it something to do', () => {
    const w = started(five());
    const told: boolean[] = [];
    w.runner.whenIdle(() => w.runner.refresh());
    w.runner.whenIdle(() => told.push(w.runner.idle()));
    w.core.move(1);
    expect(told).toEqual([]);
    w.sched.drain();
    expect(told).toEqual([true]);
  });
});

describe('start', () => {
  it('reads the inbox once and shows it', () => {
    const w = started(five());
    expect(w.calls).toEqual([{ type: 'read', list: INBOX }]);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows(A)).toEqual(['t1', 't2', 't4']);
    expect(w.runner.idle()).toBe(true);
  });

  it("another bundle on screen is a part of the inbox's rows: Gmail is asked for nothing", () => {
    const w = started(five());
    w.core.show(A);
    w.core.move(1);
    w.sched.drain();
    expect(w.core.rows()).toEqual(['t1', 't2', 't4']);
    expect(w.calls).toEqual([{ type: 'read', list: INBOX }]);
    expect(w.runner.idle()).toBe(true);
  });

  it('an inbox longer than one page of Gmail is read through all its pages', () => {
    const w = started(five(), { page: 2 });
    expect(w.calls).toEqual([{ type: 'read', list: INBOX }]);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows(A)).toEqual(['t1', 't2', 't4']);
  });

  it('a read that comes out incomplete is made again when Gmail says so, until the screen has the whole inbox', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = started(five(), { seed, page: 2, habits: { cutRead: 1 } });
      expect(made(w, 'read').map((c) => c.list)).toEqual([INBOX, INBOX, INBOX, INBOX]);
      expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
      expect(w.runner.idle()).toBe(true);
    }
  });
});

describe('archive', () => {
  it('the row leaves at once, Gmail is told about that conversation by id, and it is done when Gmail says so', () => {
    const w = started(five());
    w.core.move(1);
    const c = w.core.act(ARCHIVE)!;
    expect(w.core.rows()).toEqual(['t1', 't3', 't4', 't5']);
    expect(made(w, 'act')).toEqual([{ type: 'act', cmd: c.id, op: ARCHIVE, ids: ['t2'] }]);
    w.sched.drain();
    expect(c.state).toBe('done');
    expect(inboxOf(w)).toEqual(['t1', 't3', 't4', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it("mail on another page is marked as read by its id: Gmail has it read by showing it, so nothing makes it unread again, and z does", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const w = started(five(), { seed, page: 2, habits: { staysUnread: 1 } });
      const c = w.core.actOn(['t5'], { type: 'read', on: true }, 'next')!;
      w.sched.drain();
      expect([c.state, c.tries, w.gmail.box.get('t5')!.unread, made(w, 'act').length], `seed ${seed}`).toEqual(['done', 1, false, 1]);
      w.core.undo();
      w.sched.drain();
      expect([w.gmail.box.get('t5')!.unread, w.core.facts('t5')!.unread, w.core.commands.open()], `seed ${seed}`).toEqual([true, true, []]);
    }
  });

  it('three quick ones go to Gmail one at a time, each for its own conversation', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.core.act(ARCHIVE);
    w.core.act(ARCHIVE);
    expect(w.core.rows()).toEqual(['t4', 't5']);
    expect(made(w, 'act')).toHaveLength(1);
    w.sched.drain();
    expect(w.gmail.did.map((d) => d.ids)).toEqual([['t1'], ['t2'], ['t3']]);
    expect(inboxOf(w)).toEqual(['t4', 't5']);
  });

  it('ticked rows go as one command, and exactly those', () => {
    const w = started(five());
    w.core.pick('t2');
    w.core.pick('t5');
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect(w.gmail.did).toEqual([{ cmd: 1, op: ARCHIVE, ids: ['t2', 't5'] }]);
  });

  it("a row Gmail keeps in its list does not come back on ours", () => {
    const w = started(five(), { habits: { keptRow: 1 } });
    const seen: (readonly string[])[] = [];
    w.core.watch(() => seen.push(w.core.rows()));
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect(seen.every((rows) => !rows.includes('t1'))).toBe(true);
    expect(w.core.rows()).toEqual(['t2', 't3', 't4', 't5']);
  });

  it("mail on another page of the inbox than the one Gmail has on show is found and archived all the same", () => {
    const w = started(five(), { page: 2 });
    // Gmail shows t1 and t2. On our screen: the mail without a label, t3 and t5.
    w.core.show('nolabel');
    w.core.move(1);
    expect(w.gmail.near(['t5'])).toBe(false);
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect(did(w)).toEqual([{ cmd: 1, op: ARCHIVE, ids: ['t5'] }]);
    expect(w.core.rows('nolabel')).toEqual(['t3']);
    expect(w.runner.idle()).toBe(true);
  });

  it('ticked rows from several pages of the inbox are one command: the rows Gmail has at hand go together, each of the others by itself', () => {
    const w = started(five(), { page: 2 });
    w.core.pick('t1');
    w.core.pick('t2');
    w.core.pick('t4');
    w.core.pick('t5');
    const c = w.core.act(ARCHIVE)!;
    expect(w.core.rows()).toEqual(['t3']);
    w.sched.drain();
    expect(did(w)).toEqual([['t1', 't2'], ['t4'], ['t5']].map((ids) => ({ cmd: 1, op: ARCHIVE, ids })));
    expect(c.state).toBe('done');
    expect(inboxOf(w)).toEqual(['t3']);
  });
});

describe('z', () => {
  it('a command still waiting for its turn is dropped, and Gmail never hears of it', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.core.act(ARCHIVE);
    w.core.undo();
    expect(w.core.rows()).toEqual(['t2', 't3', 't4', 't5']);
    w.sched.drain();
    expect(w.gmail.did.map((d) => d.ids)).toEqual([['t1']]);
    expect(made(w, 'undo')).toEqual([]);
  });

  it("uses Gmail's own Undo when that is surely for the same action", () => {
    const w = started(five());
    const c = w.core.act(ARCHIVE)!;
    w.sched.advance(2000);
    const back = w.core.undo()!;
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    w.sched.drain();
    expect(made(w, 'undo')).toEqual([{ type: 'undo', cmd: back.id, of: c.id }]);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(back.state).toBe('done');
  });

  it('pressed before Gmail has answered: the mail is back at once, and Gmail is told in turn', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.core.undo();
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    w.sched.drain();
    expect(w.gmail.did.map((d) => d.op.type)).toEqual(['archive', 'inbox']);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it("pressed before Gmail's notice is up: Gmail's own Undo is asked for all the same, and nothing goes by id", () => {
    const w = started(five());
    const c = w.core.act(ARCHIVE)!;
    const back = w.core.undo()!;
    w.sched.drain();
    // (Whether the Undo is on offer yet is for Gmail's side to know: it is waited for there.)
    expect(made(w, 'undo')).toEqual([{ type: 'undo', cmd: back.id, of: c.id }]);
    expect(made(w, 'act').map((x) => x.op)).toEqual([ARCHIVE]);
    expect(back).toMatchObject({ state: 'done', tries: 1 });
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it('no notice from Gmail for the change: its Undo is not to be had, and the change is taken back by id', () => {
    const w = started(five(), { habits: { noNotice: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect(c.state).toBe('done');
    const back = w.core.undo()!;
    w.sched.drain();
    expect(made(w, 'undo')).toEqual([{ type: 'undo', cmd: back.id, of: c.id }]);
    expect(made(w, 'act').map((x) => x.op)).toEqual([ARCHIVE, BACK]);
    expect(did(w).map((d) => d.op.type)).toEqual(['archive', 'inbox']);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it('an older action is taken back by id: Gmail Undo is only for its last one', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.core.act(ARCHIVE);
    w.sched.drain();
    w.core.undo();
    w.core.undo();
    w.sched.drain();
    expect(made(w, 'undo')).toHaveLength(1);
    expect(made(w, 'act').map((c) => [c.op.type, c.ids])).toEqual([
      ['archive', ['t1']],
      ['archive', ['t2']],
      ['inbox', ['t1']],
    ]);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it("Gmail's Undo is not pressed when it would bring back more than z asks for", () => {
    const w = started(five());
    w.core.pick('t1');
    w.core.pick('t2');
    w.core.act(ARCHIVE);
    w.sched.drain();
    // A new reply brings t2 back by itself, and the inbox is read again.
    w.gmail.bump('t2');
    w.runner.refresh();
    w.sched.drain();
    const from = w.calls.length;
    const back = w.core.undo()!;
    expect(back.ids).toEqual(['t1']);
    w.sched.drain();
    // Gmail's Undo would be for both: t1 goes back by id.
    expect(made(w, 'undo', from)).toEqual([]);
    expect(made(w, 'act', from)).toEqual([{ type: 'act', cmd: back.id, op: BACK, ids: ['t1'] }]);
    expect(inboxOf(w)).toEqual(['t2', 't1', 't3', 't4', 't5']);
  });

  it("goes by id when Gmail's Undo is gone", () => {
    const w = started(five(), { habits: { undoGone: 1 } });
    w.core.act(ARCHIVE);
    w.sched.advance(2000);
    w.core.undo();
    w.sched.drain();
    expect(made(w, 'undo')).toHaveLength(1);
    expect(made(w, 'act').map((c) => c.op)).toEqual([ARCHIVE, BACK]);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });
});

describe('one conversation, one change at a time', () => {
  it('label, then archive: Gmail is told to archive only when the label is done', () => {
    const order: string[] = [];
    const w = started(five(), {
      before: (call, world) => {
        if (call.type === 'act') order.push(call.op.type + ' while ' + world.core.commands.open().map((c) => c.op.type + ':' + c.state).join(' '));
      },
    });
    w.core.act({ type: 'label', label: 'B', on: true });
    w.core.act(ARCHIVE);
    expect(w.core.rows()).toEqual(['t2', 't3', 't4', 't5']);
    w.sched.drain();
    // When Gmail is told to archive, the label is no longer among the commands still open.
    expect(order).toEqual(['label while label:running', 'archive while archive:running']);
    expect(w.gmail.box.get('t1')).toMatchObject({ inbox: false, labels: ['A', 'B'] });
  });

  it('archived on Home, an email goes on being read: Gmail is not told, and a label passes that; closed right after, the archive goes when the label is done', () => {
    const order: string[] = [];
    const w = started([mail('t1', ['A'], { starred: true }), ...five().slice(1)], {
      before: (call, world) => {
        if (call.type === 'act') order.push(call.op.type + ' while ' + world.core.commands.open().map((c) => c.op.type + ':' + c.state).join(' '));
      },
    });
    w.core.show(HOME);
    w.core.open('t1');
    w.sched.drain();
    w.core.act(ARCHIVE, 'next');
    w.sched.advance(60_000);
    expect([w.core.view.open, w.core.facts('t1')!.inbox, order]).toEqual(['t1', false, []]);
    w.core.act({ type: 'label', label: 'B', on: true }, 'next');
    w.core.close();
    w.sched.drain();
    expect(order).toEqual(['label while archive:queued label:running', 'archive while archive:running']);
    expect(w.gmail.box.get('t1')).toMatchObject({ inbox: false, labels: ['A', 'B'] });
  });
});

describe('when Gmail lets us down', () => {
  it('an action Gmail drops without a word is found out by reading the inbox, and done on the second try', () => {
    const w = started(five(), { habits: { lost: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.advance(400);
    w.gmail.habits.lost = 0;
    const seen: (readonly string[])[] = [];
    w.core.watch(() => seen.push(w.core.rows()));
    w.sched.drain();
    expect(c).toMatchObject({ state: 'done', tries: 2 });
    expect(inboxOf(w)).toEqual(['t2', 't3', 't4', 't5']);
    // The user never saw the mail come back meanwhile.
    expect(seen.every((rows) => !rows.includes('t1'))).toBe(true);
  });

  it('an action Gmail drops twice is given up: the mail is back, with a notice', () => {
    const w = started(five(), { habits: { lost: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect(c.state).toBe('failed');
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.failures()).toEqual([c]);
    expect(w.runner.idle()).toBe(true);
  });

  it("no notice from Gmail: the row leaving Gmail's list is the proof, and nothing more is asked", () => {
    const w = started(five(), { habits: { noNotice: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect(c).toMatchObject({ state: 'done', tries: 1 });
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX]);
  });

  it('no notice from Gmail, and its list keeps the row: the inbox is read, and the row being gone from it is the proof', () => {
    const w = started(five(), { habits: { noNotice: 1, keptRow: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect(c).toMatchObject({ state: 'done', tries: 1 });
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX, INBOX]);
  });

  it('delete with no notice from Gmail: the inbox cannot say where the mail went, so the mail itself is looked at', () => {
    const w = started(five(), { habits: { noNotice: 1 } });
    const c = w.core.act(TRASH)!;
    w.sched.drain();
    expect(c).toMatchObject({ state: 'done', tries: 1 });
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX, INBOX, byId(['t1'])]);
    expect(w.gmail.box.get('t1')).toMatchObject({ inbox: false, trash: true });
  });

  it('a delete Gmail lost while the mail was archived somewhere else is never called done on the strength of the inbox', () => {
    const w = started(five(), { habits: { lost: 1 } });
    const c = w.core.act(TRASH)!;
    w.sched.advance(400);
    w.gmail.habits.lost = 0;
    w.gmail.elsewhere('t1', ARCHIVE);
    const inTrash = () => !!w.gmail.box.get('t1')!.trash;
    w.core.watch(() => {
      if (c.state === 'done') expect(inTrash()).toBe(true);
    });
    w.sched.drain();
    // Out of the inbox, but not in Trash: the look at the mail itself said so, and Gmail was told again.
    expect(made(w, 'read').map((r) => r.list)).toContain(byId(['t1']));
    expect(c.tries).toBe(2);
    // The second try got it into Trash, or Gmail could not find it and the user was told.
    if (c.state === 'done') expect(inTrash()).toBe(true);
    else expect(w.core.failures()).toEqual([c]);
    expect(w.runner.idle()).toBe(true);
  });

  it('mail that is nowhere to be found any more: the command is given up with a notice, not left hanging', () => {
    const w = started(five(), { habits: { lost: 1 } });
    const c = w.core.act({ type: 'label', label: 'B', on: true })!;
    w.sched.advance(400);
    // Gmail dropped the label, and the mail was deleted for good somewhere else.
    w.gmail.vanish('t1');
    w.sched.drain();
    // Not in the inbox, and the look at the mail itself found nothing: no proof, so not done.
    expect(made(w, 'read').map((r) => r.list)).toContain(byId(['t1']));
    expect(c.state).toBe('failed');
    expect(w.core.failures()).toEqual([c]);
    expect(w.core.rows()).toEqual(['t2', 't3', 't4', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it('rows that cannot be found: the inbox is read afresh, then once more, then given up with a notice', () => {
    const w = started(five(), { habits: { refused: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.drain();
    expect(c).toMatchObject({ state: 'failed', tries: 2 });
    expect(w.gmail.did).toEqual([]);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.failures()).toEqual([c]);
  });

  it('archived somewhere else before our turn: nothing is asked of Gmail, and it is done', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.gmail.elsewhere('t2', ARCHIVE);
    const c = w.core.act(ARCHIVE)!;
    expect(c.ids).toEqual(['t2']);
    w.sched.drain();
    expect(c.state).toBe('done');
    expect(inboxOf(w)).toEqual(['t3', 't4', 't5']);
  });
});

describe('the world outside', () => {
  it('new mail shows by itself when Gmail draws it', () => {
    const w = started(five());
    w.gmail.arrive(mail('t0', ['A']));
    w.gmail.redraw();
    expect(w.core.rows()).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
    expect(w.core.view.cursor).toBe('t1');
  });

  it("mail archived somewhere else leaves when Gmail's list drops it", () => {
    const w = started(five());
    w.gmail.elsewhere('t3', ARCHIVE);
    w.gmail.redraw();
    expect(w.core.rows()).toEqual(['t1', 't2', 't4', 't5']);
  });

  it('one page of a longer inbox: new mail on it shows by itself, and nothing is made of the row it pushed off the page', () => {
    const w = started(five(), { page: 2 });
    w.gmail.arrive(mail('t0'));
    w.gmail.redraw();
    // Gmail's page now shows t0 and t1: t2 is on the next page, not gone.
    expect(w.core.rows()).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
  });

  it('mail archived somewhere else on a page Gmail does not show: the inbox is read again when Gmail says it changed', () => {
    const w = started(five(), { page: 2 });
    const from = w.calls.length;
    w.gmail.elsewhere('t4', ARCHIVE);
    w.gmail.catchUp();
    // The page on show has nothing to say about t4.
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(made(w, 'read', from).map((r) => r.list)).toEqual([INBOX]);
    w.sched.drain();
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it('new mail deleted somewhere else a moment later leaves again when Gmail takes its row away', () => {
    const w = started(five());
    w.gmail.arrive(mail('t0'));
    w.gmail.redraw();
    expect(w.core.rows()).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
    w.gmail.elsewhere('t0', TRASH);
    w.gmail.redraw();
    // The list Gmail drew again is as old as the request that loaded it: only the row being taken away is news.
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX]);
  });

  it('a new reply to mail that was looked at by itself after the inbox was read shows when Gmail draws its row', () => {
    const w = started(five(), { habits: { noNotice: 1 } });
    w.core.act(TRASH);
    w.sched.drain();
    // The delete was proven by a look at t1 itself: that look is newer than the list Gmail keeps.
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX, INBOX, byId(['t1'])]);
    w.gmail.bump('t1');
    w.gmail.redraw();
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.facts('t1')).toMatchObject({ inbox: true, unread: true });
  });

  it('one page of a longer inbox: mail archived somewhere else leaves at once when a row below it stays on the page', () => {
    const w = started(five(), { page: 3 });
    w.gmail.elsewhere('t2', ARCHIVE);
    w.gmail.redraw();
    // Gmail's page now shows t1, t3 and t4: nothing pushed t2 past t3, so it left the inbox.
    expect(w.core.rows()).toEqual(['t1', 't3', 't4', 't5']);
    expect(made(w, 'read').map((r) => r.list)).toEqual([INBOX]);
  });

  it('news Gmail draws while the inbox is being read does not hide what the read brings', () => {
    const w = started(five());
    w.runner.refresh();
    // A new reply puts t3 at the top, and Gmail draws that row anew before the read is answered.
    w.gmail.bump('t3');
    w.gmail.redraw();
    expect(w.core.rows()).toEqual(['t3', 't1', 't2', 't4', 't5']);
    // It is read somewhere else before the answer is in: the answer has it read.
    w.gmail.elsewhere('t3', { type: 'read', on: true });
    w.sched.drain();
    expect(w.core.facts('t3')!.unread).toBe(false);
    expect(w.gmail.behind.size).toBe(0);
  });

  it('mail that left the page on show for no known reason stays until the whole inbox was read', () => {
    const w = started(five(), { page: 2 });
    w.gmail.elsewhere('t1', { type: 'label', label: 'A', on: false });
    w.gmail.elsewhere('t2', ARCHIVE);
    w.gmail.redraw();
    // The page shows t1 without its label, and t3 where t2 was: t2 may be anywhere.
    expect(w.core.rows(A)).toEqual(['t2', 't4']);
    expect(w.core.rows('nolabel')).toEqual(['t1', 't3', 't5']);
    w.runner.refresh();
    w.sched.drain();
    expect(w.core.rows(A)).toEqual(['t4']);
  });

  it('a new reply brings an archived conversation back to the top', () => {
    const w = started(five());
    w.core.move(2);
    w.core.act(ARCHIVE);
    w.sched.drain();
    w.gmail.bump('t3');
    w.runner.refresh();
    w.sched.drain();
    expect(w.core.rows()).toEqual(['t3', 't1', 't2', 't4', 't5']);
  });
});

describe('reading', () => {
  it('Gmail opens the email being read by its id: no list is loaded for it', () => {
    const w = started(five(), { page: 2 });
    // t4 is on a page of the inbox Gmail does not have on show.
    w.core.open('t4');
    expect(w.runner.showing()).toBeNull();
    w.sched.drain();
    expect(w.runner.showing()).toBe('t4');
    expect(w.calls.slice(1)).toEqual([{ type: 'open', id: 't4' }]);
    w.core.close();
    w.sched.drain();
    expect(w.runner.showing()).toBeNull();
    expect(w.runner.idle()).toBe(true);
  });

  it('e while reading archives that email and opens the next', () => {
    const w = started(five());
    w.core.open();
    w.sched.drain();
    w.core.act(ARCHIVE);
    expect(w.core.view.open).toBe('t2');
    w.sched.drain();
    expect(w.gmail.did).toEqual([{ cmd: 1, op: ARCHIVE, ids: ['t1'] }]);
    expect(w.runner.showing()).toBe('t2');
    expect(w.gmail.opened).toBe('t2');
  });

  it('e e e faster than Gmail: each email archived is the one that was open on screen', () => {
    const w = started(five());
    w.core.open();
    w.sched.advance(100);
    w.core.act(ARCHIVE);
    w.sched.advance(100);
    w.core.act(ARCHIVE);
    w.sched.advance(100);
    w.core.act(ARCHIVE);
    expect(w.core.view.open).toBe('t4');
    // The next email comes first: of the two Gmail had not up it is told once the user is quiet.
    w.sched.drain();
    expect([w.runner.showing(), w.gmail.did.map((d) => d.ids)]).toEqual(['t4', [['t1']]]);
    w.runner.quiet(true);
    w.sched.drain();
    expect(w.gmail.did.map((d) => d.ids)).toEqual([['t1'], ['t2'], ['t3']]);
    expect(w.gmail.opened).toBe('t4');
    expect(inboxOf(w)).toEqual(['t4', 't5']);
  });

  it('a change Gmail could not be told of does not keep the next email waiting: that opens, and once it is left the inbox is read and the change goes again', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const w = started(five(), { seed });
      w.core.open('t1');
      w.sched.drain();
      w.gmail.habits.refused = 1;
      const c = w.core.act(ARCHIVE)!;
      const from = w.calls.length;
      until(w, () => c.state === 'checking');
      w.gmail.habits.refused = 0;
      w.sched.drain();
      expect(w.calls.slice(from).map((x) => x.type), `seed ${seed}`).toEqual(['open']);
      expect([w.runner.showing(), c.state]).toEqual(['t2', 'checking']);
      w.core.close();
      w.sched.drain();
      // What the read proves is worked out in full before anything more is asked of Gmail.
      expect(w.calls.slice(from + 1).map((x) => x.type).filter((x) => x !== 'close'), `seed ${seed}`).toEqual(['read', 'act']);
      expect(c).toMatchObject({ state: 'done', tries: 2 });
    }
  });

  describe('two keys on one email within a moment', () => {
    const LABEL: Op = { type: 'label', label: 'B', on: true };
    const LABEL2: Op = { type: 'label', label: 'C', on: true };
    const STAR: Op = { type: 'star', on: true };
    const UNREAD: Op = { type: 'read', on: false };
    /** What was asked of Gmail since `from`, in short: the kind of each change, else of the request. */
    const asked = (w: World, from: number) => w.calls.slice(from).map((c) => (c.type === 'act' ? kind(c.op) : c.type));
    const kind = (op: Op) => (op.type === 'read' ? (op.on ? 'mark as read' : 'mark as unread') : op.type);
    /** The changes Gmail is slow over from here on: it says so while nothing has shown yet that it made them. */
    const slowOver = (w: World): Set<number> => {
      const slow = new Set<number>();
      const hear = w.gmail.emit;
      w.gmail.emit = (ev) => {
        if (ev.type === 'slow' && w.core.commands.get(ev.cmd)!.state === 'sent') slow.add(ev.cmd);
        hear(ev);
      };
      return slow;
    };
    /** The email t1 is being read. */
    const reads = (seed: number, more = {}) => {
      const w = started(five(), { seed, ...more });
      w.core.open('t1');
      w.sched.drain();
      return Object.assign(w, { slow: slowOver(w), from: w.calls.length });
    };

    it('and then the next email, or the list: each change is told as soon as the one before was answered, and only then is Gmail sent on', () => {
      let quick = 0;
      for (const ops of [[LABEL, ARCHIVE], [LABEL, TRASH], [LABEL, UNREAD], [STAR, ARCHIVE], [STAR, LABEL], [LABEL, STAR], [LABEL, LABEL2, ARCHIVE], [LABEL, STAR, TRASH], [STAR, { ...STAR, on: false }, ARCHIVE]] as Op[][]) {
        for (const then of ['next', 'list'] as const) {
          for (let seed = 1; seed <= 25; seed++) {
            const w = reads(seed);
            for (const op of ops) w.core.act(op, then);
            // (What did not take the email out of the list itself: the user goes on, or back.)
            if (w.core.view.open === 't1') then === 'next' ? w.core.move(1) : w.core.close();
            const to = then === 'next' && w.core.view.open !== null ? 't2' : null;
            until(w, () => w.runner.showing() === to);
            const at = `${ops.map((op) => op.type).join(' ')}, then the ${then}, seed ${seed}`;
            const [so, sent] = [asked(w, w.from), (x: string) => x === 'open' || x === 'close'];
            // Up to the first one Gmail was slow over, and that one too. (For the last one nothing waits.)
            const first = ops.slice(0, -1).findIndex((_, i) => w.slow.has(i + 1));
            const before = so.some(sent) ? so.slice(0, so.findIndex(sent)) : so;
            expect(before, at).toEqual(ops.slice(0, first < 0 ? ops.length : first + 1).map(kind));
            // (For some changes Gmail leaves its reader by itself: then nothing has to send it to its list.)
            if (to !== null || first >= 0) expect(so.some(sent), at).toBe(true);
            if (first < 0) quick++;
            w.core.close();
            w.sched.drain();
            expect(asked(w, w.from).filter((x) => x !== 'open' && x !== 'close' && x !== 'read'), at).toEqual(ops.map(kind));
            expect(w.core.commands.open(), at).toEqual([]);
          }
        }
      }
      expect(quick).toBeGreaterThan(50);
    });

    it('a slow Gmail does not hold up the next email: 0.4s after it was told it is sent on, and the change goes once that email is left', () => {
      const w = reads(1, { habits: { lost: 1 } });
      w.core.act(LABEL);
      w.core.act(ARCHIVE);
      until(w, () => !!w.core.commands.get(1)!.told);
      const at = w.sched.now;
      until(w, () => w.calls.length > w.from + 1);
      expect(asked(w, w.from)).toEqual(['label', 'open']);
      expect(w.sched.now - at).toBeGreaterThanOrEqual(400);
      expect(w.sched.now - at).toBeLessThanOrEqual(410);
    });

    it('that Gmail was slow the first time it was told says nothing of the second: the change behind it is waited for again', () => {
      const w = reads(1);
      const c = w.core.act(LABEL)!;
      w.core.act(ARCHIVE);
      until(w, () => c.told);
      // The email's row, drawn anew, does not have the label: Gmail is told once more, and is still slow over the first time.
      w.core.update((cs) => cs.retry(c));
      w.runner.handle({ type: 'slow', cmd: c.id });
      until(w, () => w.gmail.did.filter((d) => d.cmd === c.id).length === 2);
      const at = w.calls.length;
      w.sched.advance(1);
      expect(w.calls.slice(at).map((x) => x.type)).not.toContain('open');
      expect(c.state).toBe('sent');
    });

    it('nothing else goes in between: what would take Gmail away from the email waits too, and longer than the next email', () => {
      for (let seed = 1; seed <= 25; seed++) {
        const w = reads(seed);
        // Asked for while the email is being read: it waits for the row of t5.
        const other = w.core.actOn(['t5'], ARCHIVE, 'next')!;
        w.core.act(LABEL);
        w.core.act(ARCHIVE);
        until(w, () => w.runner.showing() === 't2');
        expect(!!other.told, `seed ${seed}`).toBe(false);
        if (!w.slow.size) expect(asked(w, w.from), `seed ${seed}`).toEqual(['label', 'archive', 'open']);
        w.runner.quiet(true);
        until(w, () => !w.core.commands.open().length && w.runner.showing() === 't2');
        const told = w.calls.slice(w.from).flatMap((c) => (c.type === 'act' ? c.ids : []));
        if (!w.slow.size) expect(told, `seed ${seed}`).toEqual(['t1', 't1', 't5']);
      }
    });

    it('on a row of the list, and then another email: the same', () => {
      let quick = 0;
      for (let seed = 1; seed <= 25; seed++) {
        const w = started(five(), { seed });
        const slow = slowOver(w);
        const from = w.calls.length;
        w.core.act(LABEL);
        w.core.act(ARCHIVE);
        w.core.open('t3');
        until(w, () => w.runner.showing() === 't3');
        expect(asked(w, from), `seed ${seed}`).toEqual(slow.has(1) ? ['label', 'open'] : ['label', 'archive', 'open']);
        if (!slow.has(1)) quick++;
      }
      expect(quick).toBeGreaterThan(0);
    });

    it("a star Gmail's reader does not take waits for its row in the list: nothing is read for it, and nothing asked of Gmail while the email is read on", () => {
      for (let seed = 1; seed <= 20; seed++) {
        const w = reads(seed);
        w.gmail.habits.refused = 1;
        const c = w.core.act(STAR)!;
        until(w, () => c.state === 'queued' && w.calls.length > w.from);
        w.gmail.habits.refused = 0;
        w.sched.advance(10_000);
        expect(asked(w, w.from), `seed ${seed}`).toEqual(['star']);
        w.core.move(1);
        until(w, () => w.runner.showing() === 't2');
        expect(asked(w, w.from), `seed ${seed}`).toEqual(['star', 'star', 'open']);
        w.sched.drain();
        expect(c, `seed ${seed}`).toMatchObject({ state: 'done', tries: 1 });
      }
    });

    it('a change the reader has no way for waits for the row in the list, and is not refused there', () => {
      for (let seed = 1; seed <= 10; seed++) {
        // Gmail left the email unread: to mark it as read there is a button on its row only.
        const w = started(five(), { seed, habits: { staysUnread: 1 } });
        w.core.readsAtOnce = () => false;
        w.core.open('t1');
        w.sched.drain();
        w.core.close();
        w.runner.refresh();
        w.sched.drain();
        w.gmail.habits.staysUnread = 0;
        const from = w.calls.length;
        const said: string[] = [];
        const hear = w.gmail.emit;
        w.gmail.emit = (ev) => (said.push(ev.type), hear(ev));
        w.core.open('t1');
        const c = w.core.actOn(['t1'], { type: 'read', on: true }, 'next')!;
        until(w, () => w.runner.showing() === 't1' || c.state === 'done');
        w.core.close();
        w.sched.drain();
        expect(c.state, `seed ${seed}`).toBe('done');
        expect(said, `seed ${seed}`).not.toContain('refused');
        expect(asked(w, from).filter((x) => x !== 'open' && x !== 'close'), `seed ${seed}`).toEqual(['mark as read']);
      }
    });

    it('a change to other mail that waits for an email Gmail cannot leave yet is as new each time: it is told once that email is left', () => {
      const w = reads(1);
      const c = w.core.actOn(['t4'], STAR)!;
      // What the user writes under the email is not saved: it stays up, whatever Gmail is to leave it for.
      w.gmail.act = (cmd) => {
        w.gmail.emit({ type: 'entered', id: 't1' });
        w.gmail.emit({ type: 'refused', cmd, held: true });
      };
      for (let n = 1; n <= 5; n++) {
        w.core.close();
        w.sched.drain();
        expect([w.core.view.open, asked(w, w.from), c.state, c.tries], `time ${n}`).toEqual(['t1', Array(n).fill('star'), 'queued', 0]);
      }
      delete (w.gmail as Partial<typeof w.gmail>).act;
      w.core.close();
      w.sched.drain();
      expect([c.state, did(w).map((d) => d.ids), w.core.failures()]).toEqual(['done', [['t4']], []]);
    });
  });

  it('no list is loaded under the email being read', () => {
    const w = started(five(), {
      habits: { noNotice: 1 },
      before: (call, world) => {
        const reading = world.core.view.open !== null && world.gmail.opened === world.core.view.open;
        if (reading && call.type === 'read') throw new Error('a list was loaded under the open email');
      },
    });
    w.core.open('t2');
    w.sched.drain();
    // Gmail gives no sign that it took the star: the proof has to wait until the reader is left.
    const c = w.core.act({ type: 'star', on: true })!;
    w.sched.drain();
    expect(c.state).toBe('checking');
    expect(w.core.facts('t2')!.starred).toBe(true);
    w.core.close();
    w.sched.drain();
    expect(c.state).toBe('done');
    expect(w.runner.idle()).toBe(true);
  });

  it('a list that was being loaded takes the reader away from an email the user came back to: it is opened again', () => {
    const w = started(five());
    w.core.open('t2');
    w.sched.drain();
    w.gmail.habits.refused = 1;
    w.core.act({ type: 'label', label: 'B', on: true });
    const from = w.calls.length;
    // Back to the list right away: Gmail is free, and reads the inbox for the change it could not be told of.
    w.core.close();
    until(w, () => made(w, 'read', from).length > 0);
    w.gmail.habits.refused = 0;
    expect(made(w, 'read', from).map((r) => r.list)).toEqual([INBOX]);
    // Back on t2 before that list is in.
    w.core.open('t2');
    w.sched.drain();
    expect(w.core.view.open).toBe('t2');
    expect(w.runner.showing()).toBe('t2');
    expect(made(w, 'open', from)).toEqual([{ type: 'open', id: 't2' }]);
    expect(w.runner.idle()).toBe(true);
  });

  it('an email waits for no proof: a change Gmail was told of and did not answer is looked up once the reading is over', () => {
    const w = started(five(), { habits: { noNotice: 1 } });
    w.core.open('t2');
    w.sched.drain();
    const c = w.core.act({ type: 'star', on: true })!;
    w.sched.drain();
    expect(c.state).toBe('checking');
    const from = w.calls.length;
    w.core.move(1);
    w.sched.drain();
    expect(w.calls.slice(from)).toEqual([{ type: 'open', id: 't3' }]);
    w.core.close();
    w.sched.drain();
    expect(w.calls.slice(from).map((x) => x.type)).toEqual(['open', 'close', 'read']);
    expect(c.state).toBe('done');
  });

  describe('a label Gmail does not take for the email being read: that email itself is looked at, with nothing loaded under it', () => {
    const LABEL: Op = { type: 'label', label: 'B', on: true };
    const LOOK = { type: 'read', list: byId(['t2']) };
    /** t2 is up, and Gmail behaves like this from then on. */
    const reading = (habits: Partial<World['gmail']['habits']>, seed = 1) => {
      const w = started(five(), { seed });
      w.core.open('t2');
      w.sched.drain();
      Object.assign(w.gmail.habits, habits);
      return { w, from: w.calls.length };
    };
    const kinds = (w: World, from: number) => w.calls.slice(from).map((c) => (c.type === 'read' ? { type: c.type, list: c.list } : c.type));

    it('it goes once more, and is given up with the email still up. The next email then waits for nothing', () => {
      // (Gmail cannot be told; and it is told, says nothing and does nothing.)
      for (const habits of [{ refused: 1 }, { lost: 1 }]) {
        const { w, from } = reading(habits);
        const c = w.core.act(LABEL)!;
        expect(w.core.facts('t2')!.labels).toEqual(['A', 'B']);
        w.sched.drain();
        expect([habits, c.state, w.core.facts('t2')!.labels, w.core.commands.failures]).toEqual([habits, 'failed', ['A'], [c]]);
        expect([w.core.view.open, w.runner.showing(), kinds(w, from)]).toEqual(['t2', 't2', ['act', LOOK, 'act', LOOK]]);
        Object.assign(w.gmail.habits, { refused: 0, lost: 0 });
        const next = w.calls.length;
        w.core.move(1);
        w.sched.drain();
        expect(kinds(w, next)).toEqual(['open']);
        w.core.close();
        w.sched.drain();
        expect(w.runner.idle()).toBe(true);
      }
    });

    it('with its fate known, the inbox is not read through all its pages for it once the email is closed', () => {
      const { w } = reading({ refused: 1 });
      const c = w.core.act(LABEL)!;
      w.sched.drain();
      expect(c.state).toBe('failed');
      w.gmail.habits.refused = 0;
      const from = w.calls.length;
      w.core.close();
      w.sched.drain();
      expect([kinds(w, from), w.runner.idle()]).toEqual([['close'], true]);
    });

    it('it turns out to be made: Gmail made it without a word, or somebody else did before it could be told', () => {
      const quiet = reading({ noNotice: 1 });
      const a = quiet.w.core.act(LABEL)!;
      quiet.w.sched.drain();
      expect([a.state, kinds(quiet.w, quiet.from), did(quiet.w).length]).toEqual(['done', ['act', LOOK], 1]);
      const other = reading({ refused: 1 });
      const b = other.w.core.act(LABEL)!;
      other.w.gmail.elsewhere('t2', LABEL);
      other.w.sched.drain();
      expect([b.state, kinds(other.w, other.from), did(other.w), other.w.core.facts('t2')!.labels]).toEqual(['done', ['act', LOOK], [], ['A', 'B']]);
      // The same with that done only as it goes for the last time: it is not said to have failed.
      const last = reading({ refused: 1 });
      const c = last.w.core.act(LABEL)!;
      until(last.w, () => made(last.w, 'act', last.from).length === 2);
      last.w.gmail.elsewhere('t2', LABEL);
      last.w.sched.drain();
      expect([c.state, kinds(last.w, last.from), last.w.core.commands.failures, last.w.core.facts('t2')!.labels]).toEqual(['done', ['act', LOOK, 'act', LOOK], [], ['A', 'B']]);
    });

    it('one for more than that email waits for the inbox, as any other change does', () => {
      const w = started(five(), { habits: { lost: 1 } });
      const c = w.core.actOn(['t2', 't5'], LABEL)!;
      until(w, () => c.state === 'sent');
      const from = w.calls.length;
      w.core.open('t2');
      w.sched.drain();
      expect([c.state, kinds(w, from)]).toEqual(['checking', ['open']]);
      w.gmail.habits.lost = 0;
      w.core.close();
      w.sched.drain();
      expect([c.state, did(w).at(-1)]).toEqual(['done', { cmd: c.id, op: LABEL, ids: ['t2', 't5'] }]);
    });
  });

  describe('an email asked for while a read is with Gmail', () => {
    const many = () => Array.from({ length: 30 }, (_, i) => mail('t' + (i + 1), i % 2 ? [] : ['A']));

    it('does not wait for all the pages of the inbox: the read is hurried, once, and made again when the email is closed', () => {
      for (let seed = 1; seed <= 20; seed++) {
        // (Six pages: some 3s to go through.)
        const w = started(many(), { seed, page: 5 });
        w.runner.refresh();
        w.sched.advance(seed * 40);
        const from = w.calls.length;
        const at = w.sched.now;
        w.core.open('t2');
        w.core.open('t3');
        until(w, () => w.calls.length > from);
        expect(w.sched.now - at, `seed ${seed}`).toBeLessThanOrEqual(130);
        expect(w.hurried, `seed ${seed}`).toBe(1);
        w.sched.advance(20_000);
        expect(w.calls.slice(from), `seed ${seed}`).toEqual([{ type: 'open', id: 't3' }]);
        w.core.close();
        w.sched.drain();
        expect(w.calls.slice(from), `seed ${seed}`).toEqual([{ type: 'open', id: 't3' }, { type: 'close' }, { type: 'read', list: INBOX }]);
        expect(w.hurried).toBe(1);
        expect(w.runner.idle()).toBe(true);
      }
    });

    it('a read cut short proves nothing of what it did not see: a change that waited for it goes on waiting, and is not taken for refused by the mail', () => {
      for (let seed = 1; seed <= 20; seed++) {
        const w = started(many(), { seed, page: 5 });
        w.core.open('t1');
        w.sched.drain();
        w.gmail.habits.refused = 1;
        const c = w.core.act(ARCHIVE)!;
        until(w, () => c.state === 'checking');
        w.gmail.habits.refused = 0;
        // The inbox is being read before t2 opens. The user goes on to t3.
        expect(w.core.view.open).toBe('t2');
        const from = w.calls.length;
        w.core.move(1);
        until(w, () => w.runner.showing() === 't3');
        expect(w.calls.slice(from).map((x) => x.type), `seed ${seed}`).toEqual(['open']);
        expect(c, `seed ${seed}`).toMatchObject({ state: 'checking', tries: 1 });
        w.core.close();
        w.sched.drain();
        expect(c, `seed ${seed}`).toMatchObject({ state: 'done', tries: 2 });
        expect(w.runner.idle()).toBe(true);
      }
    });

    it('a look at one conversation that is cut short is made again, and does not count as one where it did not come up', () => {
      for (let seed = 1; seed <= 20; seed++) {
        const w = started(five(), { seed, habits: { noNotice: 1 } });
        const c = w.core.act(TRASH)!;
        const looks = () => made(w, 'read').filter((x) => x.list === byId(['t1'])).length;
        for (let n = 1; n <= 3; n++) {
          until(w, () => looks() === n);
          w.sched.advance(100);
          w.core.open('t3');
          until(w, () => w.runner.showing() === 't3');
          expect(c.state, `seed ${seed}`).toBe('checking');
          w.core.close();
        }
        w.sched.drain();
        expect([looks(), c.state, c.tries], `seed ${seed}`).toEqual([4, 'done', 1]);
      }
    });

    it("the panel's order is not set by a read that was cut short, but by the one made for it", () => {
      const w = started(many(), { page: 5 });
      let asked: boolean[] = [];
      const loaded = w.core.loaded.bind(w.core);
      w.core.loaded = (list, stamp, rows, complete, forIt) => {
        if (list === INBOX) asked.push(!!forIt);
        loaded(list, stamp, rows, complete, forIt);
      };
      w.runner.refresh();
      w.sched.advance(100);
      w.core.open('t2');
      w.sched.drain();
      w.core.close();
      w.sched.drain();
      expect(asked).toEqual([false, true]);
    });

    it('nothing is hurried while Gmail shows what is wanted: a change to the email that is being read', () => {
      const w = started(many(), { page: 5 });
      w.core.open('t1');
      w.sched.drain();
      const c = w.core.act({ type: 'label', label: 'B', on: true })!;
      w.sched.drain();
      expect(w.hurried).toBe(0);
      expect([c.state, w.runner.showing()]).toEqual(['done', 't1']);
    });
  });

  it("the user leaves with Gmail's own Back button: reading is over, and the email is not opened again", () => {
    const w = started(five());
    w.core.open('t2');
    w.sched.drain();
    const from = w.calls.length;
    w.gmail.back();
    expect(w.core.view.open).toBeNull();
    expect(w.core.view.cursor).toBe('t2');
    w.sched.drain();
    expect(w.calls.slice(from)).toEqual([]);
    expect(w.runner.idle()).toBe(true);
  });

  it("Gmail's own Back button pressed while the next email is on its way: that one is not shown either", () => {
    const w = started(five());
    w.core.open('t2');
    w.sched.drain();
    w.core.move(1);
    w.gmail.back();
    expect(w.core.view.open).toBeNull();
    w.sched.drain();
    expect(w.runner.showing()).toBeNull();
    expect(w.gmail.opened).toBeNull();
    expect(w.runner.idle()).toBe(true);
  });

  it('a change to mail that is not the open email waits until the reader is left', () => {
    const w = started(five());
    w.core.act(ARCHIVE);
    w.sched.drain();
    w.core.open('t3');
    w.sched.drain();
    // Take back the archive of t1 while reading t3: t1 is back on our list at once.
    w.core.act({ type: 'star', on: true });
    w.sched.drain();
    const from = w.calls.length;
    w.core.undo();
    w.core.undo();
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    w.sched.drain();
    expect(w.gmail.opened).toBe('t3');
    // The star on the open email is taken back right away; bringing t1 back would load another page.
    expect(made(w, 'act', from).map((c) => c.op.type)).toEqual(['star']);
    expect(inboxOf(w)).toEqual(['t2', 't3', 't4', 't5']);
    w.core.close();
    w.sched.drain();
    expect(made(w, 'act', from).map((c) => c.op.type)).toEqual(['star', 'inbox']);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.runner.idle()).toBe(true);
  });

  it('an email Gmail cannot open: the reader closes rather than show another one', () => {
    const w = started(five(), { habits: { refused: 1 } });
    w.core.open('t2');
    w.sched.drain();
    expect(w.core.view.open).toBeNull();
    expect(w.runner.showing()).toBeNull();
  });

  it('the email Gmail shows is read from that moment on our screen, as Gmail makes it by itself', () => {
    const w = started(five());
    w.core.open('t2');
    expect(w.core.facts('t2')!.unread).toBe(true);
    w.sched.advance(900);
    expect(w.runner.showing()).toBe('t2');
    expect(w.core.facts('t2')!.unread).toBe(false);
    expect(w.core.facts('t1')!.unread).toBe(true);
    // Gmail gets to it a little later, and its row says so once the list is back.
    w.sched.drain();
    expect(w.gmail.box.get('t2')!.unread).toBe(false);
    w.core.close();
    w.sched.drain();
    expect(w.core.facts('t2')!.unread).toBe(false);
  });

  it('an email read from a page Gmail does not have on show stays read on our screen after it is closed', () => {
    const w = started(five(), { page: 2 });
    w.core.open('t4');
    w.sched.drain();
    w.core.close();
    w.sched.drain();
    // Gmail's page shows t1 and t2: no row is there to say that t4 is read now.
    expect(w.core.facts('t4')!.unread).toBe(false);
    expect(w.runner.idle()).toBe(true);
  });

  it('an email Gmail left unread after all is made read there, once the inbox was read', () => {
    const w = started(five(), { habits: { staysUnread: 1 } });
    w.core.open('t2');
    w.sched.drain();
    expect(w.core.facts('t2')!.unread).toBe(false);
    w.core.close();
    w.runner.refresh();
    w.sched.drain();
    expect([w.core.facts('t2')!.unread, w.gmail.box.get('t2')!.unread]).toEqual([false, false]);
    expect(w.gmail.did).toMatchObject([{ op: { type: 'read', on: true }, ids: ['t2'] }]);
  });
});

describe('opened behind our list', () => {
  /** Two rows to a page: t1 and t2 are at hand, and all others are found by their ids. */
  const paged = (more = {}) => started(five(), { page: 2, ...more });
  const told = (w: World) => made(w, 'act').map((c) => c.ids);

  it('a change to several goes one conversation at a time, and z in the middle of it ends it there', () => {
    const w = paged();
    for (const id of ['t3', 't4', 't5']) w.core.pick(id);
    const c = w.core.act(ARCHIVE)!;
    expect(told(w)).toEqual([['t3']]);
    w.core.undo();
    w.sched.drain();
    expect(told(w)).toEqual([['t3'], ['t3']]);
    expect(c.ids).toEqual(['t3']);
    expect(inboxOf(w)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it('an email asked for meanwhile waits for the one under way, and goes before the others', () => {
    const w = paged();
    for (const id of ['t3', 't4', 't5']) w.core.pick(id);
    w.core.act(ARCHIVE);
    w.core.open('t1');
    until(w, () => w.gmail.opened === 't1');
    expect(told(w)).toEqual([['t3']]);
    // While it is being read nothing goes by id.
    w.sched.advance(20_000);
    expect(told(w)).toEqual([['t3']]);
    w.core.close();
    w.sched.drain();
    expect(told(w)).toEqual([['t3'], ['t4'], ['t5']]);
    expect(inboxOf(w)).toEqual(['t1', 't2']);
  });

  it('both keys pressed while Gmail is busy: the email that was asked for goes before a change by id to other mail, and before mail is made unread again', () => {
    for (const which of ['t4', 't5']) {
      for (let seed = 1; seed <= 10; seed++) {
        const w = started(five().map((f) => ({ ...f, unread: true })), { page: 2, seed });
        if (which === 't4') {
          // Archived by its id, and so read in Gmail: it is to be made unread again.
          w.core.pick('t4');
          w.core.act(ARCHIVE);
          until(w, () => !w.gmail.box.get('t4')!.unread);
        }
        w.runner.refresh();
        if (which === 't5') {
          w.core.pick('t5');
          w.core.act(ARCHIVE);
        }
        w.core.open('t1');
        const from = w.calls.length;
        until(w, () => w.gmail.opened === 't1');
        expect(w.calls.slice(from).map((c) => c.type)).toEqual(['open']);
        w.core.close();
        w.sched.drain();
        expect(w.gmail.box.get(which)).toMatchObject({ inbox: false, unread: true });
      }
    }
  });

  it('a change to the very email that is asked for goes first: up in the reader it could not be made any more', () => {
    const w = paged();
    // Archived, and its Undo is gone by the time z is pressed: it can only be brought back by its id.
    w.core.act(ARCHIVE);
    w.sched.drain();
    w.sched.advance(NOTICE_FOR + 1000);
    const from = w.calls.length;
    // Gmail is busy when both keys are pressed.
    w.runner.refresh();
    w.core.undo();
    w.core.open('t1');
    until(w, () => w.gmail.opened === 't1');
    expect(w.calls.slice(from).map((c) => c.type)).toEqual(['read', 'undo', 'act', 'open']);
    expect(w.gmail.box.get('t1')!.inbox).toBe(true);
    expect(w.core.view.open).toBe('t1');
  });

  it('mail that was unread shows unread at every moment, and is unread in Gmail in the end', () => {
    const rows = five().map((f) => ({ ...f, unread: f.id !== 't5' }));
    const w = started(rows, { page: 2 });
    w.core.watch(() => expect(['t3', 't4', 't5'].map((id) => w.core.facts(id)!.unread)).toEqual([true, true, false]));
    for (const id of ['t3', 't4', 't5']) w.core.pick(id);
    w.core.act({ type: 'label', label: 'B', on: true });
    w.sched.drain();
    expect(['t3', 't4', 't5'].map((id) => [w.gmail.box.get(id)!.unread, w.gmail.box.get(id)!.labels.includes('B')])).toEqual([[true, true], [true, true], [false, true]]);
    expect(w.core.failures()).toEqual([]);
  });

  it('brought back it takes one way out, with what makes it unread again in the same step, and nothing else is asked for in between', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = started(five().map((f) => ({ ...f, unread: true })), { seed, page: 2 });
      for (const id of ['t4', 't5']) {
        w.core.actOn([id], ARCHIVE);
        w.sched.drain();
      }
      w.sched.advance(20_000);
      const from = w.calls.length;
      let peeked = 0;
      const { emit } = w.gmail;
      w.gmail.emit = (ev) => {
        if (ev.type === 'peeked') peeked++;
        emit(ev);
      };
      w.core.undo();
      w.core.undo();
      w.sched.drain();
      expect(w.calls.slice(from).flatMap((c) => (c.type === 'act' ? [`${c.op.type} ${c.ids}`] : [])), `seed ${seed}`).toEqual(['inbox t5', 'read t5', 'inbox t4', 'read t4']);
      expect([peeked, w.core.failures()], `seed ${seed}`).toEqual([2, []]);
      for (const id of ['t4', 't5']) expect(w.gmail.box.get(id), `seed ${seed}`).toMatchObject({ inbox: true, unread: true });
    }
  });

  it('not with the user on their way into that very email: they have read it then', () => {
    const w = started(five().map((f) => ({ ...f, unread: true })), { page: 2 });
    w.core.actOn(['t4'], ARCHIVE);
    w.sched.drain();
    w.sched.advance(20_000);
    const from = w.calls.length;
    const c = w.core.undo()!;
    until(w, () => c.state === 'running');
    w.core.open('t4');
    w.sched.drain();
    expect(w.calls.slice(from).flatMap((x) => (x.type === 'act' ? [`${x.op.type} ${x.ids}`] : []))).toEqual(['inbox t4']);
    expect(w.gmail.box.get('t4')).toMatchObject({ inbox: true, unread: false });
  });

  it('where the second was not tried it goes by itself after that', () => {
    const w = started(five().map((f) => ({ ...f, unread: true })), { page: 2 });
    w.core.actOn(['t4'], ARCHIVE);
    w.sched.drain();
    w.sched.advance(20_000);
    const c = w.core.undo()!;
    until(w, () => c.state === 'running');
    // Gmail does nothing of the first at that moment.
    w.gmail.habits.refused = 1;
    until(w, () => c.state !== 'running');
    const mend = w.core.commands.open().find((x) => x.mends)!;
    expect([mend.state, mend.tries, mend.told]).toEqual(['queued', 0, false]);
    w.gmail.habits.refused = 0;
    w.sched.drain();
    expect(w.gmail.box.get('t4')).toMatchObject({ inbox: true, unread: true });
  });

  it('a change to several does not go along with one that is about one of them', () => {
    const { commands } = started(five().map((f) => ({ ...f, unread: false })), { page: 2 }).core;
    const c = commands.add({ type: 'read', on: false }, ['t4', 't5'])!;
    expect([c.ids.length, commands.follows('t4')]).toEqual([2, null]);
    expect(commands.add({ type: 'read', on: false }, ['t3'])).toBe(commands.follows('t3'));
  });

  it('mail the user has read since stays read', () => {
    const w = started(five().map((f) => ({ ...f, unread: true })), { page: 2 });
    w.core.pick('t4');
    w.core.act({ type: 'label', label: 'B', on: true });
    w.core.open('t4');
    until(w, () => w.gmail.opened === 't4');
    w.sched.advance(5000);
    w.core.close();
    w.sched.drain();
    expect(w.gmail.box.get('t4')).toMatchObject({ unread: false, labels: ['A', 'B'] });
    expect(w.core.facts('t4')!.unread).toBe(false);
  });

  it('mail is not made unread again while an email is up, also not in the moment Gmail has left that one and has not said so yet', () => {
    const w = started(five().map((f) => ({ ...f, unread: true })));
    w.core.open('t1');
    w.sched.drain();
    expect(w.gmail.opened).toBe('t1');
    // Gmail has gone back to its list by itself: t2 has its row there, and the core has not heard of it.
    const near = w.gmail.near.bind(w.gmail);
    w.gmail.near = (ids, op) => ids.includes('t2') || near(ids, op);
    w.gmail.box.set('t2', { ...w.gmail.box.get('t2')!, unread: false });
    const from = w.calls.length;
    const acts = () => w.calls.slice(from).flatMap((c) => (c.type === 'act' ? [[c.op, c.ids]] : []));
    w.core.update((cs) => cs.peeked('t2'));
    expect(acts()).toEqual([]);
    w.gmail.near = near;
    w.core.close();
    w.sched.drain();
    expect(acts()).toEqual([[{ type: 'read', on: false }, ['t2']]]);
  });

  it('a look from before Gmail was told a second time does not count against it: that is looked at once more, and not given up', () => {
    const LABEL: Op = { type: 'label', label: 'B', on: true };
    for (let seed = 1; seed <= 10; seed++) {
      const w = started(five(), { seed, habits: { noNotice: 1 } });
      // Two that are not in the inbox: only a look at the mail itself shows its labels.
      w.core.actOn(['t3'], ARCHIVE);
      w.core.actOn(['t5'], ARCHIVE);
      w.sched.drain();
      // Gmail drops the first change without a word, and says nothing of the second one either.
      w.gmail.habits.lost = 1;
      const one = w.core.actOn(['t3'], LABEL)!;
      until(w, () => one.told);
      w.gmail.habits.lost = 0;
      const two = w.core.actOn(['t5'], LABEL)!;
      until(w, () => two.told);
      // The user reads an email until Gmail's time for both is up. After that the inbox is read, and they are looked at one by one.
      const reads = (): void => {
        w.core.open('t1');
        w.sched.advance(10_000);
        expect([one.state, two.state], `seed ${seed}`).toEqual(['checking', 'checking']);
        w.core.close();
      };
      reads();
      // The first one is told again, and before the other is looked at the user reads once more.
      until(w, () => one.tries === 2 && one.told);
      reads();
      w.sched.drain();
      expect([one.state, one.tries, two.state, w.core.failures()], `seed ${seed}`).toEqual(['done', 2, 'done', []]);
      expect(['t3', 't5'].map((id) => w.gmail.box.get(id)!.labels.includes('B')), `seed ${seed}`).toEqual([true, true]);
    }
  });

  it('a look that does not come up is made once more before a change is taken for not made', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = started(five(), { seed, habits: { noNotice: 1, keptRow: 1, refused: 0.3 } });
      w.core.act(TRASH);
      w.sched.drain();
      const looks = made(w, 'read').filter((c) => c.list === byId(['t1'])).length;
      if (w.gmail.did.length) expect(w.core.failures(), `seed ${seed}, ${looks} looks`).toEqual([]);
    }
  });

  it('nor are two that do not come up in a row the end of it: a change that was made is not said to have failed', () => {
    for (const [last, comesUp] of [[3, true], [LOOKS, false]] as const) {
      const w = started(five(), { habits: { noNotice: 1 } });
      const looks = () => made(w, 'read').filter((c) => c.list === byId(['t3'])).length;
      // It is not in the inbox: only a look at the mail itself shows its labels.
      w.core.actOn(['t3'], ARCHIVE);
      w.sched.drain();
      const c = w.core.actOn(['t3'], { type: 'label', label: 'B', on: true })!;
      until(w, () => c.told);
      // (By itself the model of Gmail never misses one twice in a row.)
      w.gmail.habits.refused = 1;
      until(w, () => {
        (w.gmail as unknown as { missed: null }).missed = null;
        return looks() === last;
      });
      if (comesUp) w.gmail.habits.refused = 0;
      expect([c.tries, c.state]).toEqual([1, 'checking']);
      until(w, () => c.state !== 'checking');
      expect([looks(), c.state === 'done'], String(comesUp)).toEqual([last, comesUp]);
    }
  });
});

describe('nothing is asked of Gmail twice at once', () => {
  it('a burst of everything still goes one request at a time', () => {
    // FakeGmail throws when a second request arrives while one is with it.
    const w = world(five());
    w.runner.refresh();
    w.core.show(A);
    w.core.act(ARCHIVE);
    w.core.open();
    w.core.act({ type: 'star', on: true });
    w.core.undo();
    w.core.close();
    w.runner.refresh();
    w.sched.drain();
    expect(w.runner.idle()).toBe(true);
  });
});

describe('a search for what may have been changed elsewhere', () => {
  const WORK = 'search:in:inbox label:a';
  const searched = (w: World, from = 0) => made(w, 'read', from).filter((r) => r.list === WORK).length;
  const checking = (w: World) => {
    const over: { ids: string[] | null; cut: boolean }[] = [];
    w.runner.check(WORK, (came, cut) => over.push({ ids: came && came.rows.map((f) => f.id), cut }));
    return over;
  };

  it('is made when there is nothing else, and what it says is known then; until it is over the runner is not idle', () => {
    const w = started(five());
    w.gmail.elsewhere('t4', { type: 'read', on: true });
    const over = checking(w);
    expect([searched(w), w.runner.idle()]).toEqual([1, false]);
    w.sched.drain();
    expect([over, w.runner.idle()]).toEqual([[{ ids: ['t1', 't2', 't4'], cut: false }], true]);
    expect(w.core.facts('t4')!.unread).toBe(false);
  });

  it('waits for everything that is still to be done', () => {
    const w = started(five());
    w.core.actOn(['t3'], ARCHIVE);
    w.runner.refresh();
    const from = w.calls.length;
    checking(w);
    expect(searched(w)).toBe(0);
    w.sched.drain();
    expect(w.calls.slice(from).at(-1)).toMatchObject({ type: 'read', list: WORK });
    expect(searched(w)).toBe(1);
  });

  it('is cut short for a change, for the inbox and for an email, which is told, and it is not made again by itself', () => {
    for (const wants of [(w: World) => void w.core.actOn(['t3'], ARCHIVE), (w: World) => w.runner.refresh(), (w: World) => w.core.open('t3')]) {
      const w = started(five());
      const over = checking(w);
      w.sched.advance(100);
      expect(over).toEqual([]);
      wants(w);
      w.sched.drain();
      expect([over, w.hurried, searched(w)]).toEqual([[{ ids: null, cut: true }], 1, 1]);
    }
  });
});
