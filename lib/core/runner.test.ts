import { describe, expect, it } from 'vitest';
import { mail, started, world, type Call, type World } from '../sim/world';
import { byId, INBOX, labelView, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const BACK: Op = { type: 'inbox', from: 'archive' };
const TRASH: Op = { type: 'trash' };
const A = labelView('A');
const five = () => [mail('t1', ['A']), mail('t2', ['A']), mail('t3'), mail('t4', ['A']), mail('t5')];

/** The requests of one kind made since `from`. */
const made = <T extends Call['type']>(w: World, type: T, from = 0) => w.calls.slice(from).filter((c): c is Extract<Call, { type: T }> => c.type === type);
const inboxOf = (w: World) => w.gmail.query(INBOX).map((f) => f.id);

describe('start', () => {
  it('reads the inbox once and shows it', () => {
    const w = started(five());
    expect(w.calls).toEqual([{ type: 'read', list: INBOX }]);
    expect(w.core.rows()).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(w.core.rows(A)).toEqual(['t1', 't2', 't4']);
    expect(w.runner.idle()).toBe(true);
  });

  it("has Gmail's list follow the bundle on screen once the user stays on it", () => {
    const w = started(five());
    w.core.show(A);
    w.sched.drain();
    expect(made(w, 'read')).toHaveLength(1);
    w.core.rest();
    w.sched.drain();
    expect(made(w, 'read').map((c) => c.list)).toEqual([INBOX, A]);
    expect(w.runner.idle()).toBe(true);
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
    const seen: string[][] = [];
    w.core.watch(() => seen.push(w.core.rows()));
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect(seen.every((rows) => !rows.includes('t1'))).toBe(true);
    expect(w.core.rows()).toEqual(['t2', 't3', 't4', 't5']);
  });

  it('mail in another bundle than the one Gmail shows is found and archived all the same', () => {
    const w = started(five());
    w.core.show(A);
    w.core.rest();
    w.sched.drain();
    w.core.show('nolabel');
    w.core.act(ARCHIVE);
    w.sched.drain();
    expect(w.gmail.did).toEqual([{ cmd: 1, op: ARCHIVE, ids: ['t3'] }]);
    expect(w.core.rows('nolabel')).toEqual(['t5']);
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
});

describe('when Gmail lets us down', () => {
  it('an action Gmail drops without a word is found out by reading the inbox, and done on the second try', () => {
    const w = started(five(), { habits: { lost: 1 } });
    const c = w.core.act(ARCHIVE)!;
    w.sched.advance(400);
    w.gmail.habits.lost = 0;
    const seen: string[][] = [];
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

  it('no notice from Gmail: the inbox is read, and the row being gone is the proof', () => {
    const w = started(five(), { habits: { noNotice: 1 } });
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

  it("mail that leaves a bundle's list for no known reason: the inbox is read to find out what happened", () => {
    const w = started(five());
    w.core.show(A);
    w.core.rest();
    w.sched.drain();
    const from = w.calls.length;
    w.gmail.elsewhere('t2', { type: 'label', label: 'A', on: false });
    w.gmail.redraw();
    w.sched.drain();
    expect(made(w, 'read', from).map((r) => r.list)).toEqual([INBOX, A]);
    expect(w.core.rows(A)).toEqual(['t1', 't4']);
    expect(w.core.rows('nolabel')).toEqual(['t2', 't3', 't5']);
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
  for (const split of [false, true]) {
    const mode = split ? 'right split' : 'no split';

    it(`${mode}: Gmail opens the email being read`, () => {
      const w = started(five(), { split });
      w.core.open('t2');
      expect(w.runner.showing()).toBeNull();
      w.sched.drain();
      expect(w.runner.showing()).toBe('t2');
      expect(made(w, 'open')).toEqual([{ type: 'open', id: 't2' }]);
      w.core.close();
      w.sched.drain();
      expect(w.runner.showing()).toBeNull();
      expect(w.runner.idle()).toBe(true);
    });

    it(`${mode}: e while reading archives that email and opens the next`, () => {
      const w = started(five(), { split });
      w.core.open();
      w.sched.drain();
      w.core.act(ARCHIVE);
      expect(w.core.view.open).toBe('t2');
      w.sched.drain();
      expect(w.gmail.did).toEqual([{ cmd: 1, op: ARCHIVE, ids: ['t1'] }]);
      expect(w.runner.showing()).toBe('t2');
      expect(w.gmail.opened).toBe('t2');
    });

    it(`${mode}: e e e faster than Gmail: each email archived is the one that was open on screen`, () => {
      const w = started(five(), { split });
      w.core.open();
      w.sched.advance(100);
      w.core.act(ARCHIVE);
      w.sched.advance(100);
      w.core.act(ARCHIVE);
      w.sched.advance(100);
      w.core.act(ARCHIVE);
      expect(w.core.view.open).toBe('t4');
      w.sched.drain();
      expect(w.gmail.did.map((d) => d.ids)).toEqual([['t1'], ['t2'], ['t3']]);
      expect(w.gmail.opened).toBe('t4');
      expect(inboxOf(w)).toEqual(['t4', 't5']);
    });

    it(`${mode}: no list is loaded under the email being read`, () => {
      const w = started(five(), {
        split,
        habits: { noNotice: 1 },
        before: (call, world) => {
          const reading = world.core.view.open !== null && world.gmail.opened === world.core.view.open;
          if (reading && call.type === 'read') throw new Error('a list was loaded under the open email');
        },
      });
      w.core.open('t2');
      w.sched.drain();
      // Gmail gives no notice for the label: the proof has to wait until the reader is left.
      const c = w.core.act({ type: 'label', label: 'B', on: true })!;
      w.sched.drain();
      expect(c.state).toBe('checking');
      expect(w.core.facts('t2')!.labels).toEqual(['A', 'B']);
      w.core.close();
      w.sched.drain();
      expect(c.state).toBe('done');
      expect(w.runner.idle()).toBe(true);
    });
  }

  it('no split: a change to mail that is not the open email waits until the reader is left', () => {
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

  it('Gmail marks the open email read, and our row follows', () => {
    const w = started(five(), { split: true });
    w.core.open('t2');
    w.sched.drain();
    expect(w.core.facts('t2')!.unread).toBe(false);
    expect(w.core.facts('t1')!.unread).toBe(true);
  });
});

describe('nothing is asked of Gmail twice at once', () => {
  it('a burst of everything still goes one request at a time', () => {
    // FakeGmail throws when a second request arrives while one is with it.
    const w = world(five());
    w.runner.refresh();
    w.core.show(A);
    w.core.rest();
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
