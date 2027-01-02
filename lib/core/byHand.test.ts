import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING } from './bundles';
import { AWAY, OTHER } from './byHand';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import type { Port, PortEvent } from './port';
import { Runner } from './runner';
import { INBOX, labelView, type Op } from './types';

const ARCHIVE: Op = { type: 'archive' };
const BACK: Op = { type: 'inbox', from: 'archive' };
const UNREAD: Op = { type: 'read', on: false };
const A = labelView('A');

/** The core and its runner before a Gmail that does nothing by itself: what it is asked is written down, and the test says what it answers. */
function bench() {
  const core = new Core(() => ({ ...DEFAULT_PANEL, ...DEFAULT_GROUPING }));
  const asked: string[] = [];
  const hurried: (boolean | undefined)[] = [];
  let before = (): void => {};
  const port: Port = {
    near: () => true,
    kept: () => [],
    also: () => false,
    act: (cmd, op, ids) => void asked.push(`act ${cmd} ${op.type} ${ids}`),
    undo: (cmd, of) => void asked.push(`undo ${cmd} of ${of}`),
    beforeUndo: () => before(),
    read: (list) => void asked.push(`read ${list}`),
    hurry: (now) => void hurried.push(now),
    open: (id) => void asked.push(`open ${id}`),
    close: () => void asked.push('close'),
  };
  const runner = new Runner(core, port);
  const rows = ['t1', 't2', 't3', 't4'].map((id) => mail(id, ['A'], { unread: false }));
  core.loaded(INBOX, core.mail.tick(), rows, true, true);
  const say = (...evs: PortEvent[]) => evs.forEach((ev) => runner.handle(ev));
  let hands = 0;
  return {
    core,
    asked,
    /** Gmail was to be done with what it is at, and whether at once. */
    hurried,
    say,
    rows,
    /** This has happened by the time z is pressed, and is told only then. */
    before: (fn: () => void) => void (before = fn),
    /** The user does this with Gmail itself. */
    byHand: (op: Op, ids: string[], more: { only?: true; takes?: number; stamp?: number; step?: number } = {}) => {
      say({ type: 'theirs', cmd: --hands, op, ids, ...more });
      return hands;
    },
    /** One of our keys, carried out by Gmail. */
    ours: (id: string) => {
      const c = core.actOn([id], ARCHIVE)!;
      say({ type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: true });
      return c;
    },
    /** The command z made is told Gmail, and Gmail does it. */
    done: () => {
      const cmd = Number(/^\w+ (\d+)/.exec(asked[asked.length - 1]!)![1]);
      say({ type: 'told', cmd }, { type: 'acked', cmd, undo: false });
    },
    inbox: () => core.rows(INBOX),
    failed: () => core.commands.failures.map((c) => [c.undoes !== undefined, c.ids]),
  };
}

describe('a change the user makes with Gmail itself', () => {
  it('is on our screen at once, in the list and in the counts, and Gmail is told nothing', () => {
    const b = bench();
    b.byHand(ARCHIVE, ['t2']);
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
    expect(b.core.rows(A)).toHaveLength(3);
    expect(b.asked).toEqual([]);
  });

  it("is the newest change: z asks for Gmail's own Undo of it, by the number Gmail's side knows it by", () => {
    const b = bench();
    b.ours('t1');
    const t = b.byHand(ARCHIVE, ['t2']);
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.asked.slice(1)).toEqual([`undo ${z.id} of ${t}`]);
  });

  it('is waited for: the next change to that mail is told once Gmail has shown this one', () => {
    const b = bench();
    const t = b.byHand({ type: 'label', label: 'B', on: true }, ['t2']);
    const c = b.core.actOn(['t2'], ARCHIVE)!;
    expect(b.asked).toEqual([]);
    b.say({ type: 'acked', cmd: t, undo: true });
    expect(b.asked).toEqual([`act ${c.id} archive t2`]);
  });

  it("goes by the opposite change once Gmail's Undo is for something else, as one of ours does: ours, theirs, ours, and z z z", () => {
    const b = bench();
    b.ours('t1');
    b.say({ type: 'acked', cmd: b.byHand(ARCHIVE, ['t2']), undo: true });
    const third = b.ours('t3');
    b.asked.length = 0;
    const z1 = b.core.undo()!;
    b.done();
    expect(b.inbox()).toEqual(['t3', 't4']);
    const z2 = b.core.undo()!;
    b.done();
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    const z3 = b.core.undo()!;
    b.done();
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
    expect(b.asked).toEqual([`undo ${z1.id} of ${third.id}`, `act ${z2.id} inbox t2`, `act ${z3.id} inbox t1`]);
    expect(b.core.undo()).toBeNull();
    expect(b.failed()).toEqual([]);
  });

  it('two of theirs that are told late, one after the other: each is as old as its press, and the later one is taken back first', () => {
    for (const same of [false, true]) {
      const b = bench();
      const label = (name: string): Op => ({ type: 'label', label: name, on: true });
      const first = b.core.mail.tick();
      const second = same ? first : b.core.mail.tick();
      const ours = b.core.actOn(['t3'], ARCHIVE)!;
      b.core.mail.tick();
      const one = b.byHand(label('B'), ['t2'], { stamp: first });
      const two = b.byHand(label('C'), ['t2'], { stamp: second });
      expect([0, 0, 0].map(() => b.core.undo()!.undoes), `same: ${same}`).toEqual([ours.id, ...[two, one].map((n) => b.core.commands.get(n)!.id)]);
    }
  });

  it('seen a moment after it was made stands before what was given here since: z z', () => {
    const b = bench();
    b.ours('t1');
    const stamp = b.core.mail.tick();
    b.ours('t3');
    b.byHand({ type: 'label', label: 'A', on: false }, ['t2'], { stamp });
    expect(b.core.undo()!.ids).toEqual(['t3']);
    expect(b.core.undo()!.op).toEqual({ type: 'label', label: 'A', on: true });
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('and so of two of theirs, a label taken off and a star clicked right behind it: the star shows first, and z is about the star', () => {
    const b = bench();
    const [label, star] = [b.core.mail.tick(), b.core.mail.tick()];
    b.byHand({ type: 'star', on: true }, ['t2'], { stamp: star });
    b.byHand({ type: 'label', label: 'A', on: false }, ['t2'], { stamp: label });
    expect(b.core.undo()!.op).toEqual({ type: 'star', on: false });
    expect(b.core.undo()!.op).toEqual({ type: 'label', label: 'A', on: true });
  });

  it('that nothing has shown yet as z is pressed is told first: z is about that, and waits for its Undo', () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    b.before(() => b.byHand(AWAY, ['t2'], { only: true }));
    const z = b.core.undo()!;
    expect(z.ids).toEqual(['t2']);
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    b.say({ type: 'acked', cmd: -1, undo: true });
    expect(b.asked).toEqual([`undo ${z.id} of -1`]);
  });

  it('leaves the ticks alone: they are for our own keys', () => {
    const b = bench();
    b.core.pick('t2');
    b.core.pick('t3');
    b.byHand({ type: 'star', on: true }, ['t2']);
    expect(b.core.view.picked).toEqual(['t2', 't3']);
    b.byHand(ARCHIVE, ['t3']);
    expect(b.core.view.picked).toEqual(['t2']);
  });

  it('uses them up where it is about every mail that is ticked, as one of our keys does: over the email that is up and ticked, too', () => {
    const b = bench();
    b.core.open('t2');
    b.core.pick('t2');
    b.byHand({ type: 'star', on: true }, ['t2']);
    expect([b.core.view.picked, b.core.view.open]).toEqual([[], 't2']);
  });

  it('that a look shows Gmail never made is off our screen, is not told Gmail from here, and nothing is said of it', () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const t = b.byHand(ARCHIVE, ['t2']);
    b.say({ type: 'silent', cmd: t });
    expect(b.asked).toEqual([`read ${INBOX}`]);
    b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.slice(1), complete: true, asked: true });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.asked).toHaveLength(1);
    expect(b.failed()).toEqual([]);
    // z is about the change before it then.
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('is about nothing but the mail it changed: what was so before is not put back by z', () => {
    const b = bench();
    b.ours('t1');
    // (Archived once more, in a list of a label: it was not in the inbox any more.)
    const t = b.byHand(ARCHIVE, ['t1', 't2']);
    b.say({ type: 'acked', cmd: t, undo: false });
    expect(b.core.undo()!.ids).toEqual(['t2']);
    const again = b.byHand(ARCHIVE, ['t1']);
    b.say({ type: 'lapsed', cmd: again });
    b.core.undo();
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.asked.some((a) => a.endsWith('inbox t1'))).toBe(false);
  });
});

describe('what the user did with Gmail itself before a key of ours, told only after it', () => {
  it('does not stand in the way back: z for a bundle that was cleared has that bundle on screen again', () => {
    const b = bench();
    const x = mail('t5', ['B'], { unread: false });
    b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: [...b.rows, x], complete: true, asked: true });
    b.core.show(A);
    const stamp = b.core.mail.tick();
    const c = b.core.clear(ARCHIVE)!;
    expect(b.core.view.key).toBe(labelView('B'));
    // (They clicked the x of a label just before: Gmail's Undo is the first to tell.)
    b.byHand(AWAY, [], { only: true, stamp });
    expect(b.core.undo()!.undoes).toBe(c.id);
    expect([b.core.view.key, b.core.rows(A).length]).toEqual([A, 4]);
  });
});

describe('a change of ours to the same mail that still waits as the user takes back the one before it with Gmail itself', () => {
  const label = (name: string, on: boolean): Op => ({ type: 'label', label: name, on });
  /** The first is done, `second` waits only for Gmail to be free, and the user clicks Gmail's Undo for the first. */
  function waiting(second: Op) {
    const b = bench();
    const first = b.core.actOn(['t2'], label('x', true))!;
    b.say({ type: 'told', cmd: first.id });
    const next = b.core.actOn(['t2'], second)!;
    const other = b.core.actOn(['t3'], ARCHIVE)!;
    b.say({ type: 'acked', cmd: first.id, undo: true });
    b.byHand(label('x', false), ['t2'], { takes: first.id });
    return { ...b, next, other };
  }

  it('is not called done on the word of that before Gmail has answered it', () => {
    const b = waiting(label('x', false));
    b.say({ type: 'told', cmd: b.other.id });
    expect(b.next.state).toBe('queued');
    b.say({ type: 'acked', cmd: -1, undo: false });
    expect(b.next.state).toBe('done');
  });

  it('goes once Gmail has, and before the next email is opened', () => {
    const b = waiting(label('y', true));
    b.core.open('t4');
    b.asked.length = 0;
    b.say({ type: 'told', cmd: b.other.id });
    expect(b.asked).toEqual([]);
    b.say({ type: 'acked', cmd: -1, undo: false });
    b.say({ type: 'told', cmd: b.next.id });
    expect(b.asked).toEqual([`act ${b.next.id} label t2`, 'open t4']);
  });
});

describe('a change of ours that Gmail was told of and did not answer, and then the user changes the same thing of that mail with Gmail itself', () => {
  /** The label goes on t2 and t3, and Gmail says nothing. Then the user takes it off t2 there. */
  function later() {
    const b = bench();
    const c = b.core.actOn(['t2', 't3'], { type: 'label', label: 'B', on: true })!;
    b.say({ type: 'told', cmd: c.id }, { type: 'silent', cmd: c.id });
    const stamp = b.core.mail.tick();
    b.byHand({ type: 'label', label: 'B', on: false }, ['t2']);
    b.asked.length = 0;
    return { ...b, c, stamp };
  }

  it('theirs is the later word: ours is told once more about the other mail alone', () => {
    const b = later();
    b.say({ type: 'rows', list: INBOX, stamp: b.stamp, rows: b.rows, complete: true, asked: true });
    b.say({ type: 'acked', cmd: -1, undo: false });
    expect(b.asked).toEqual([`act ${b.c.id} label t3`]);
    expect(b.core.facts('t2')!.labels).toEqual(['A']);
  });

  it('one that Gmail never heard of comes after theirs, as it stands on screen', () => {
    const b = bench();
    b.core.actOn(['t4'], ARCHIVE);
    const c = b.core.actOn(['t2'], { type: 'label', label: 'B', on: true })!;
    b.byHand({ type: 'label', label: 'B', on: false }, ['t2']);
    b.say({ type: 'acked', cmd: -1, undo: false }, { type: 'told', cmd: 1 });
    expect([c.state, b.asked.at(-1)]).toEqual(['running', `act ${c.id} label t2`]);
  });

  it('and once that is told, the mail is as ours has it, for the next key too: Gmail got it last', () => {
    const b = bench();
    const x = (on: boolean): Op => ({ type: 'label', label: 'B', on });
    b.core.actOn(['t4'], ARCHIVE);
    // On and off again, while Gmail is at the archive. Before it hears of that the user puts the label on there.
    b.core.actOn(['t2'], x(true));
    const off = b.core.actOn(['t2'], x(false))!;
    b.byHand(x(true), ['t2']);
    b.say({ type: 'acked', cmd: -1, undo: false }, { type: 'told', cmd: 1 }, { type: 'told', cmd: off.id }, { type: 'acked', cmd: off.id, undo: false });
    expect([off.state, b.core.facts('t2')!.labels]).toEqual(['done', ['A']]);
    const on = b.core.actOn(['t2'], x(true))!;
    expect([on.ids, b.asked.at(-1)]).toEqual([['t2'], `act ${on.id} label t2`]);
  });

  it("the part of ours that Gmail has yet to hear of is none of it any more: that mail is back by Gmail's Undo, and is neither deleted nor called so", () => {
    const b = bench();
    const first = b.ours('t2');
    // Two are deleted, the one that was archived a moment ago among them. Gmail is told of the other one first.
    const c = b.core.actOn(['t1', 't2'], { type: 'trash' })!;
    b.say({ type: 'told', cmd: c.id, ids: ['t1'] });
    b.byHand(BACK, ['t2'], { takes: first.id });
    b.say({ type: 'acked', cmd: -1, undo: false }, { type: 'acked', cmd: c.id, undo: true });
    expect([c.state, c.ids, b.inbox()]).toEqual(['done', ['t1'], ['t2', 't3', 't4']]);
    expect(b.asked.filter((s) => s.startsWith(`act ${c.id}`))).toEqual([`act ${c.id} trash t1,t2`]);
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('nothing is left of one Gmail was seen not to have made: z is about the change before it', () => {
    const b = bench();
    const other = b.ours('t1');
    const c = b.core.actOn(['t2'], { type: 'label', label: 'B', on: true })!;
    b.say({ type: 'told', cmd: c.id }, { type: 'silent', cmd: c.id });
    // A look shows the mail without the label, and the user puts it on themselves before Gmail is told again.
    const stamp = b.core.mail.tick();
    b.core.update((cs) => cs.evidence(b.core.mail.observe(INBOX, stamp, b.rows.slice(1), false)));
    expect(c.state).toBe('queued');
    const t = b.byHand(c.op, ['t2']);
    expect([c.state, c.ids]).toEqual(['cancelled', []]);
    expect(b.core.commands.get(t)!.ids).toEqual(['t2']);
    expect([b.core.undo()!.undoes, b.core.undo()!.undoes]).toEqual([b.core.commands.get(t)!.id, other.id]);
  });
});

describe('the email being read', () => {
  it("goes as it does for our own keys: the next one comes up beside our list, else the list is back", () => {
    for (const goes of ['next', 'list'] as const) {
      const b = bench();
      b.core.goes = () => goes;
      b.core.open('t2');
      b.byHand(ARCHIVE, ['t2']);
      expect(b.core.view.open).toBe(goes === 'next' ? 't3' : null);
      expect(b.core.view.cursor).toBe('t3');
    }
  });

  it('closes when it is marked unread there', () => {
    const b = bench();
    b.core.open('t2');
    b.byHand(UNREAD, ['t2']);
    expect(b.core.view.open).toBeNull();
    expect(b.core.facts('t2')!.unread).toBe(true);
  });
});

describe('a change no key of ours makes (snoozed, muted, moved, reported as spam)', () => {
  it("is taken back by Gmail's own Undo", () => {
    const b = bench();
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
    b.done();
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
    expect(b.failed()).toEqual([]);
  });

  it("z pressed before Gmail's notice is up waits for that, and goes before anything else", () => {
    const b = bench();
    const t = b.byHand(AWAY, ['t2'], { only: true });
    const z = b.core.undo()!;
    expect(b.asked).toEqual([]);
    b.say({ type: 'acked', cmd: t, undo: true });
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
  });

  it("with its Undo gone, z changes nothing, not for a moment, and says so; the next z is about the change before it", () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true }, { type: 'lapsed', cmd: t });
    const seen: (readonly string[])[] = [];
    b.core.watch(() => void seen.push(b.inbox()));
    expect(b.core.undo()).not.toBeNull();
    expect(seen.every((rows) => rows.join() === 't3,t4')).toBe(true);
    expect(b.asked).toEqual([]);
    expect(b.failed()).toEqual([[true, ['t2']]]);
    expect(b.core.undo()!.ids).toEqual(['t1']);
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
  });

  it('nor when Gmail was told something else since: ours, theirs, ours, and z z z', () => {
    const b = bench();
    b.ours('t1');
    b.say({ type: 'acked', cmd: b.byHand(AWAY, ['t2'], { only: true }), undo: true });
    b.ours('t3');
    b.asked.length = 0;
    b.core.undo();
    b.done();
    b.core.undo();
    expect(b.asked).toHaveLength(1);
    expect(b.inbox()).toEqual(['t3', 't4']);
    expect(b.failed()).toEqual([[true, ['t2']]]);
    b.core.undo();
    b.done();
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
  });

  it("is never put back by a change of ours, also when Gmail's Undo was gone by the time it was asked for", () => {
    const b = bench();
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    b.say({ type: 'refused', cmd: z.id });
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
    expect(b.failed()).toEqual([[true, ['t2']]]);
  });

  it("nor when Gmail's Undo was pressed and the mail did not come back", () => {
    const b = bench();
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    b.say({ type: 'told', cmd: z.id }, { type: 'silent', cmd: z.id });
    b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.filter((f) => f.id !== 't2'), complete: true, asked: true });
    b.say({ type: 'rows', list: 'id:t2', stamp: b.core.mail.tick(), rows: [{ ...b.rows[1]!, inbox: false, trash: false }], complete: false, asked: true });
    expect(b.asked.filter((a) => a.startsWith('act'))).toEqual([]);
    expect(b.failed()).toEqual([[true, ['t2']]]);
  });

  it("stays the newest for z where the mail turns out to be in the inbox all the same: Gmail knows what it did, and has the Undo for it", () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'news', list: INBOX, rows: [b.rows[1]!] });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    const z = b.core.undo()!;
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
  });
});

describe('a change of which it is not known yet to which mail it was', () => {
  it("is the newest for z all the same, by Gmail's own Undo", () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const t = b.byHand(AWAY, [], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    const z = b.core.undo()!;
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
    b.done();
    expect(b.failed()).toEqual([]);
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
  });

  it('taken back, it may be the very mail archived here right after z: Gmail is told of that, though it was seen leaving the inbox a moment before', () => {
    const b = bench();
    const t = b.byHand(AWAY, [], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    const e = b.core.actOn(['t2'], ARCHIVE)!;
    // It was t2 that was muted: its row goes only now, and is back with Gmail's Undo.
    b.say({ type: 'gone', ids: ['t2'] });
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
    b.done();
    expect(b.asked.slice(1)).toEqual([`act ${e.id} archive t2`]);
  });

  it('is on our screen once that is known, and is still one change', () => {
    const b = bench();
    b.say({ type: 'theirs', cmd: -1, op: AWAY, ids: [], only: true }, { type: 'acked', cmd: -1, undo: true });
    b.say({ type: 'theirs', cmd: -1, op: AWAY, ids: ['t2'], only: true });
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
    const z = b.core.undo()!;
    expect(b.asked).toEqual([`undo ${z.id} of -1`]);
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
    expect(b.core.undo()).toBeNull();
  });
});

describe('something with an Undo that is about no mail (a draft discarded, a message sent)', () => {
  /** Gmail has a notice for it, with its Undo. Returns its number. */
  const noted = (b: ReturnType<typeof bench>, ids: string[] = []): number => {
    const cmd = b.byHand(AWAY, ids, { only: true });
    b.say({ type: 'acked', cmd, undo: true });
    b.asked.length = 0;
    return cmd;
  };

  it("is what z is for while Gmail's Undo for it is on offer, and the next z is for the change before it", () => {
    const b = bench();
    b.ours('t1');
    const cmd = noted(b);
    b.core.undo();
    expect([b.asked, b.inbox()]).toEqual([[`undo 3 of ${cmd}`], ['t2', 't3', 't4']]);
    b.done();
    b.core.undo();
    expect([b.inbox(), b.failed()]).toEqual([['t1', 't2', 't3', 't4'], []]);
  });

  it('is passed over once that is gone: z brings back the mail archived before it', () => {
    const b = bench();
    b.ours('t1');
    b.say({ type: 'lapsed', cmd: noted(b) }, { type: 'lapsed', cmd: noted(b) });
    const back = b.core.undo()!;
    expect([b.inbox(), b.failed(), b.asked]).toEqual([['t1', 't2', 't3', 't4'], [], [`act ${back.id} inbox t1`]]);
    b.done();
    expect(b.core.undo()).toBeNull();
  });

  it('is passed over once Gmail was told something else: ours, that, ours, and z z', () => {
    const b = bench();
    b.ours('t1');
    noted(b);
    b.ours('t3');
    b.core.undo();
    b.done();
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    b.core.undo();
    expect([b.inbox(), b.failed()]).toEqual([['t1', 't2', 't3', 't4'], []]);
  });

  it('with nothing before it, z says that it cannot be taken back, once', () => {
    const b = bench();
    b.say({ type: 'lapsed', cmd: noted(b) }, { type: 'lapsed', cmd: noted(b) });
    expect(b.core.undo()).not.toBeNull();
    expect([b.failed(), b.asked]).toEqual([[[true, []]], []]);
    expect(b.core.undo()).toBeNull();
  });

  it.each<[string, string[], string[]]>([
    ['mail that is not known here', ['t9'], []],
    ['mail that came to be known after its notice', [], ['t2']],
  ])('is not passed over where it was about %s: z says that this one stays', (_what, at, later) => {
    const b = bench();
    b.ours('t1');
    const cmd = noted(b, at);
    if (later.length) b.say({ type: 'theirs', cmd, op: AWAY, ids: later, only: true });
    b.say({ type: 'lapsed', cmd });
    b.core.undo();
    expect([b.inbox().includes('t1'), b.failed(), b.asked]).toEqual([false, [[true, later]], []]);
    b.core.undo();
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4'].filter((id) => !later.includes(id)));
  });
});

describe('a change of mail that has no name here (a category, important or not)', () => {
  it('shows nowhere: no row, no count and no tick is another one for it', () => {
    const b = bench();
    b.core.pick('t2');
    const seen = () => JSON.stringify([b.inbox(), b.core.rows(A), b.core.view, b.rows.map((r) => b.core.facts(r.id))]);
    const before = seen();
    b.byHand(OTHER, [], { only: true });
    expect([seen(), b.asked]).toEqual([before, []]);
  });

  it("is what z is for by Gmail's own Undo, and the next z is for the change before it", () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const cmd = b.byHand(OTHER, [], { only: true });
    b.say({ type: 'acked', cmd, undo: true });
    b.core.undo();
    expect([b.asked, b.inbox()]).toEqual([[`undo 3 of ${cmd}`], ['t2', 't3', 't4']]);
    b.done();
    b.core.undo();
    expect([b.inbox(), b.failed()]).toEqual([['t1', 't2', 't3', 't4'], []]);
  });

  it('is not passed over once that is gone: z says that this one stays, and the next z is for the change before it', () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const cmd = b.byHand(OTHER, [], { only: true });
    b.say({ type: 'acked', cmd, undo: true }, { type: 'lapsed', cmd });
    b.core.undo();
    expect([b.inbox(), b.failed(), b.asked]).toEqual([['t2', 't3', 't4'], [[true, []]], []]);
    b.core.undo();
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
  });

  it('made by one press with a label: one z takes the label back and says that not all of it is, and the next z is for the change before', () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    b.say({ type: 'acked', cmd: b.byHand(OTHER, [], { only: true, step: 7 }), undo: false });
    b.say({ type: 'acked', cmd: b.byHand({ type: 'label', label: 'B', on: true }, ['t2'], { step: 7 }), undo: false });
    b.core.undo();
    expect([b.core.facts('t2')!.labels, b.failed(), b.inbox()]).toEqual([['A'], [[true, []]], ['t2', 't3', 't4']]);
    b.done();
    b.core.undo();
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
  });
});

describe("the user presses Gmail's own Undo", () => {
  it('for a change of ours: it is taken back on our screen at once, and z is about the change before it', () => {
    const b = bench();
    b.ours('t1');
    const c = b.ours('t2');
    b.asked.length = 0;
    b.byHand(BACK, ['t2'], { takes: c.id });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.core.view.cursor).toBe('t2');
    expect(b.asked).toEqual([]);
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('for a z of ours that brought back mail thought to be in Trash, which was not: it is archived again, and not in Trash', () => {
    const b = bench();
    const trash: Op = { type: 'trash' };
    const c = b.core.actOn(['t2'], trash)!;
    b.say({ type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: false });
    const z = b.core.undo()!;
    b.say({ type: 'told', cmd: z.id }, { type: 'acked', cmd: z.id, undo: true });
    b.byHand(ARCHIVE, ['t2'], { takes: z.id });
    expect(b.inbox()).toEqual(['t1', 't3', 't4']);
    expect(b.core.facts('t2')).toMatchObject({ inbox: false, trash: false });
  });

  it('for one of their own', () => {
    const b = bench();
    b.ours('t1');
    b.asked.length = 0;
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    b.byHand(BACK, ['t2'], { takes: t });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.failed()).toEqual([]);
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('for the last part of a command that went in parts: only that is back, and z is still there for the rest', () => {
    const b = bench();
    const c = b.core.actOn(['t1', 't2'], ARCHIVE)!;
    b.say({ type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: true });
    c.asked = ['t2'];
    b.byHand(BACK, ['t2'], { takes: c.id });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    expect(b.core.undo()!.ids).toEqual(['t1']);
  });

  it('for a label, just as ours that takes it off again is told: that one changes nothing then, nor would its Undo. z puts the label on by the id', () => {
    const b = bench();
    const x = (on: boolean): Op => ({ type: 'label', label: 'x', on });
    const on = b.core.actOn(['t2'], x(true))!;
    b.say({ type: 'told', cmd: on.id }, { type: 'acked', cmd: on.id, undo: true });
    const off = b.core.actOn(['t2'], x(false))!;
    expect(b.asked.at(-1)).toBe(`act ${off.id} label t2`);
    b.byHand(x(false), ['t2'], { takes: on.id });
    b.say({ type: 'acked', cmd: -1, undo: false }, { type: 'told', cmd: off.id }, { type: 'acked', cmd: off.id, undo: true });
    expect(off.state).toBe('done');
    const z = b.core.undo()!;
    expect(z.op).toEqual(x(true));
    expect(b.asked.at(-1)).toBe(`act ${z.id} label t2`);
  });

  it("for a label, and then that of the one after it, which put on again what the first Undo had put on: that one changes nothing, and nothing is said to be off", () => {
    const b = bench();
    const x = (on: boolean): Op => ({ type: 'label', label: 'A', on });
    // (All of them have the label. It is taken off t2, and put on again within a moment.)
    const off = b.core.actOn(['t2'], x(false))!;
    b.say({ type: 'told', cmd: off.id }, { type: 'acked', cmd: off.id, undo: true });
    const on = b.core.actOn(['t2'], x(true))!;
    expect(b.asked.at(-1)).toBe(`act ${on.id} label t2`);
    // Gmail's label menu is on its way for that as the user presses Gmail's Undo of the first.
    b.byHand(x(true), ['t2'], { takes: off.id });
    b.say({ type: 'acked', cmd: -1, undo: false }, { type: 'told', cmd: on.id }, { type: 'acked', cmd: on.id, undo: true });
    // And then its Undo of the second. Gmail gives t2 what it had before that: the label.
    const back = b.core.commands.get(b.byHand(x(false), ['t2'], { takes: on.id }))!;
    b.say({ type: 'acked', cmd: -2, undo: false });
    expect([back.ids, b.core.facts('t2')!.labels]).toEqual([[], ['A']]);
    // (Both are taken back: z has nothing left.)
    expect([b.core.undo(), b.failed()]).toEqual([null, []]);
  });

  it('for a label that one of two had already, put on it on another device as ours was being told: only the other one loses it', () => {
    const b = bench();
    const x = (on: boolean): Op => ({ type: 'label', label: 'B', on });
    const c = b.core.actOn(['t2', 't3'], x(true))!;
    expect(b.asked).toEqual([`act ${c.id} label t2,t3`]);
    b.say({ type: 'news', list: INBOX, rows: [mail('t2', ['A', 'B'], { unread: false })] });
    b.say({ type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: true });
    const back = b.core.commands.get(b.byHand(x(false), ['t2', 't3'], { takes: c.id }))!;
    expect(back.ids).toEqual(['t3']);
    expect(['t2', 't3'].map((id) => b.core.facts(id)!.labels)).toEqual([['A', 'B'], ['A']]);
  });

  it("is the way for z where nothing else takes a change back, also of mail that had left the inbox before it", () => {
    const b = bench();
    b.ours('t1');
    // The inbox is being read, and t1 waits for that to come back to it. The user snoozes it where they still see it.
    b.say({ type: 'stale' });
    b.core.actOn(['t1'], BACK);
    const t = b.byHand(AWAY, ['t1'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: [], complete: false, asked: true });
    expect(b.asked.at(-1)).toBe(`undo ${z.id} of ${t}`);
  });

  describe('for one of two changes, and nobody can say which, and Gmail turns out not to have the mail as our key asked', () => {
    /** A label of ours is told, they archive other mail with Gmail itself, and press the Undo that comes. `made`: Gmail had shown by then that it did theirs. */
    function either(o: { made?: boolean; theirs?: string[]; open?: true } = {}) {
      const b = bench();
      const c = b.core.actOn(['t2'], { type: 'label', label: 'B', on: true })!;
      b.say({ type: 'told', cmd: c.id });
      const t = o.open ? 0 : b.byHand(ARCHIVE, o.theirs ?? ['t3']);
      if (o.made) b.say({ type: 'acked', cmd: t, undo: false });
      b.say({ type: 'perhaps', cmds: o.open ? [c.id] : [c.id, t], ...(o.open ? { open: true } : {}) });
      return {
        ...b,
        c,
        /** Gmail said nothing, and its inbox has these: the label is on none of them. What it is told then, what the user is told, and what became of the change. */
        look: (...ids: string[]) => {
          b.asked.length = 0;
          b.say({ type: 'silent', cmd: c.id });
          b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.filter((r) => ids.includes(r.id)), complete: true, asked: true });
          return [b.asked.filter((a) => !a.startsWith('read')), b.failed().length, b.core.commands.get(c.id)!.state];
        },
      };
    }

    it('theirs stands: ours is what they took back. It is not made once more, and nothing is said', () => {
      const b = either({ made: true });
      expect(b.look('t1', 't2', 't4')).toEqual([[], 0, 'failed']);
      expect(b.core.facts('t2')!.labels).toEqual(['A']);
    });

    it('theirs had been made, and is off: it was for that, so Gmail never made ours, and is told once more', () => {
      const b = either({ made: true });
      expect(b.look('t1', 't2', 't3', 't4')).toEqual([[`act ${b.c.id} label t2`], 0, 'running']);
      expect(b.core.facts('t2')!.labels).toEqual(['A', 'B']);
      // From then on it is a change like any other: given up in the end, and the user told so.
      b.say({ type: 'told', cmd: b.c.id });
      expect(b.look('t1', 't2', 't3', 't4')).toEqual([[], 1, 'failed']);
    });

    it('nothing had shown that Gmail made theirs: it may have been for either. It is not made once more, and the user is told', () => {
      expect(either().look('t1', 't2', 't3', 't4')).toEqual([[], 1, 'failed']);
      // (Of which mail theirs was is not known.)
      expect(either({ made: true, theirs: [] }).look('t1', 't2', 't4')).toEqual([[], 1, 'failed']);
    });

    it('that Gmail had made theirs was seen before they pressed the Undo, and nothing of it since: that is no sign that it stands', () => {
      const b = bench();
      const c = b.core.actOn(['t2'], { type: 'label', label: 'B', on: true })!;
      const t = b.byHand(ARCHIVE, ['t3']);
      const look = (...ids: string[]): PortEvent => ({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.filter((r) => ids.includes(r.id)), complete: ids.length > 1, asked: true });
      b.say({ type: 'acked', cmd: t, undo: false }, look('t1', 't2', 't4'));
      b.say({ type: 'told', cmd: c.id }, { type: 'perhaps', cmds: [c.id, t] }, { type: 'silent', cmd: c.id });
      b.say(look('t2'));
      expect([c.state, b.failed().length]).toEqual(['failed', 1]);
    });

    it('or for something they pressed of which nothing has shown yet: that may be all it was for, until it is known', () => {
      expect(either({ open: true }).look('t1', 't2', 't3', 't4')).toEqual([[], 1, 'failed']);
      // A row shows that ours is off before it is: that is waited for.
      const soon = either({ open: true });
      soon.say({ type: 'rows', list: INBOX, stamp: soon.core.mail.tick(), rows: soon.rows, complete: true, asked: false });
      expect([soon.core.facts('t2')!.labels, soon.c.state, soon.failed()]).toEqual([['A'], 'sent', []]);
      soon.say({ type: 'perhaps', cmds: [soon.c.id] });
      expect([soon.c.state, soon.failed()]).toEqual(['failed', []]);
      // Gmail did nothing of what they pressed: it was for ours.
      const none = either({ open: true });
      none.say({ type: 'perhaps', cmds: [none.c.id] });
      expect(none.look('t1', 't2', 't3', 't4')).toEqual([[], 0, 'failed']);
      // It did, and that is off again.
      const some = either({ open: true });
      const t = some.byHand(ARCHIVE, ['t3']);
      some.say({ type: 'perhaps', cmds: [some.c.id, t] });
      some.asked.length = 0;
      expect(some.look('t1', 't2', 't3', 't4')).toEqual([[`act ${some.c.id} label t2`], 0, 'running']);
    });

    it('Gmail shows that it had made ours, after a look had shown that it is off: they took it back', () => {
      const b = either({ open: true });
      b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows, complete: true, asked: false });
      b.say({ type: 'acked', cmd: b.c.id, undo: false });
      expect([b.c.state, b.failed()]).toEqual(['failed', []]);
    });

    it('one that does stand is done, as ever', () => {
      const b = either({ made: true });
      b.say({ type: 'silent', cmd: b.c.id });
      b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.map((r) => (r.id === 't2' ? { ...r, labels: ['A', 'B'] } : r)), complete: true, asked: true });
      expect([b.core.commands.get(b.c.id)!.state, b.failed()]).toEqual(['done', []]);
    });
  });

  it('for one part of a command or for another change, with the next part on its way, and that part comes to nothing: it is told once more where the Undo was for the part before', () => {
    for (const [off, then] of [[true, 'running'], [false, 'done']] as const) {
      const b = bench();
      const other = b.core.actOn(['t3'], { type: 'star', on: true })!;
      b.say({ type: 'told', cmd: other.id }, { type: 'acked', cmd: other.id, undo: false });
      const c = b.core.actOn(['t1', 't2'], { type: 'label', label: 'B', on: true })!;
      b.say({ type: 'told', cmd: c.id, ids: ['t1'] }, { type: 'acked', cmd: c.id, undo: true }, { type: 'told', cmd: c.id });
      expect([c.asked, c.proven]).toEqual([['t2'], ['t1']]);
      b.say({ type: 'perhaps', cmds: [c.id, other.id] }, { type: 'silent', cmd: c.id });
      b.asked.length = 0;
      const rows = b.rows.map((r) => ({ ...r, starred: r.id === 't3', labels: r.id === 't1' && !off ? [...r.labels, 'B'] : r.labels }));
      b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows, complete: true, asked: true });
      expect([b.asked, c.state, b.failed()], `off: ${off}`).toEqual([off ? [`act ${c.id} label t2`] : [], then, []]);
    }
  });

  it('for one part of a command, with the next part on its way: back is what the Undo was for', () => {
    const b = bench();
    const c = b.core.actOn(['t1', 't2'], ARCHIVE)!;
    b.say({ type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: true });
    c.asked = ['t1'];
    b.byHand(BACK, ['t2'], { takes: c.id });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
  });
});

describe("what Gmail's own Undo of such a change brings back", () => {
  it('is not mail that Gmail had out of the inbox before it: that stays with the z that is still to bring it back', () => {
    const b = bench();
    b.ours('t1');
    const first = b.core.undo()!;
    // (Gmail has yet to be told of that.)
    const t = b.byHand(AWAY, ['t1'], { only: true });
    expect(b.inbox()).toEqual(['t2', 't3', 't4']);
    const z = b.core.undo()!;
    expect([z.undoes, z.ids]).toEqual([b.core.commands.get(t)!.id, []]);
    expect(b.inbox()).toEqual(['t1', 't2', 't3', 't4']);
    // Its own Undo is not on offer any more, and Gmail's for the other is: both go, each its own way.
    b.asked.length = 0;
    b.say({ type: 'acked', cmd: t, undo: true }, { type: 'refused', cmd: first.id });
    expect(b.asked).toEqual([`undo ${z.id} of ${t}`]);
    b.done();
    expect(b.asked[1]).toBe(`act ${first.id} inbox t1`);
    b.done();
    expect([z.state, first.state, b.inbox(), b.failed()]).toEqual(['done', 'done', ['t1', 't2', 't3', 't4'], []]);
  });

  it('nor is it where the user pressed that Undo themselves', () => {
    const b = bench();
    b.ours('t1');
    b.core.undo();
    const t = b.byHand(AWAY, ['t1'], { only: true });
    const back = b.core.commands.get(b.byHand(BACK, ['t1'], { takes: t }))!;
    expect([back.ids, b.inbox()]).toEqual([[], ['t1', 't2', 't3', 't4']]);
  });

  it('has to be seen in the inbox: where the inbox is read without it, the user is told at once, and nothing is asked of Gmail once more', () => {
    const b = bench();
    const t = b.byHand(AWAY, ['t2'], { only: true });
    b.say({ type: 'acked', cmd: t, undo: true });
    const z = b.core.undo()!;
    b.asked.length = 0;
    b.say({ type: 'told', cmd: z.id }, { type: 'silent', cmd: z.id });
    expect([b.asked, z.state]).toEqual([[`read ${INBOX}`], 'checking']);
    b.say({ type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows.filter((r) => r.id !== 't2'), complete: true, asked: true });
    expect([z.state, b.inbox(), b.failed()]).toEqual(['failed', ['t1', 't3', 't4'], [[true, ['t2']]]]);
    expect(b.asked).toHaveLength(1);
  });
});

describe('an email the user has read, and that Gmail did not mark by itself', () => {
  /** t2 was read, its row says "unread" all the same, and the user is on t3: Gmail is to be told of it. */
  function toTell() {
    const b = bench();
    const unread = b.rows.map((r) => ({ ...r, unread: r.id === 't2' }));
    b.core.loaded(INBOX, b.core.mail.tick(), unread, true, true);
    b.core.open('t2');
    b.say({ type: 'opened', id: 't2', asked: true });
    b.core.move(1);
    b.say({ type: 'opened', id: 't3', asked: true }, { type: 'news', list: INBOX, rows: unread });
    b.asked.length = 0;
    return { b, c: b.core.commands.open()[0]! };
  }

  it('is marked as read once their email is closed', () => {
    const { b, c } = toTell();
    b.core.close();
    expect([c.mends, b.asked, b.core.facts('t2')!.unread]).toEqual(['read', [`act ${c.id} read t2`], false]);
  });

  it('stays unread where they mark it as unread with Gmail itself before that', () => {
    const { b, c } = toTell();
    b.byHand({ type: 'read', on: false }, ['t2']);
    b.core.close();
    b.say({ type: 'opened', id: null, asked: true });
    expect([c.state, b.asked, b.core.facts('t2')!.unread]).toEqual(['cancelled', ['close'], true]);
  });

  it('and where Gmail is just about to be told that it was read: that is given up at once', () => {
    const { b, c } = toTell();
    b.core.close();
    b.say({ type: 'opened', id: null, asked: true });
    b.asked.length = 0;
    b.byHand({ type: 'read', on: false }, ['t2']);
    b.say({ type: 'refused', cmd: c.id, held: true });
    expect([b.hurried, b.asked, c.state, b.core.facts('t2')!.unread]).toEqual([[true], [], 'cancelled', true]);
  });
});

describe('unread mail that was opened behind our list, and is being made unread again', () => {
  /** A star for it by its id: Gmail has it as read from then on, and is about to be told "unread". */
  function mending() {
    const b = bench();
    b.core.loaded(INBOX, b.core.mail.tick(), b.rows.map((r) => ({ ...r, unread: r.id === 't2' })), true, true);
    const c = b.core.actOn(['t2'], { type: 'star', on: true })!;
    b.say({ type: 'peeked', id: 't2' }, { type: 'told', cmd: c.id }, { type: 'acked', cmd: c.id, undo: false });
    const [, cmd] = /^act (\d+) read t2$/.exec(b.asked[b.asked.length - 1]!)!;
    b.asked.length = 0;
    return { b, c: b.core.commands.get(Number(cmd))! };
  }

  it.each([1, 2])('is left read where the user marks it as read with Gmail itself: that is given up at once, also at try %d', (tries) => {
    // (Random use, 1187: Gmail's Undo of "unread again" was pressed as the next one was about to be told. Gmail had it unread then, and the list said read.)
    const { b, c } = mending();
    expect(c.mends).toBe('unread');
    c.tries = tries;
    b.byHand({ type: 'read', on: true }, ['t2']);
    expect([b.hurried, b.core.facts('t2')!.unread]).toEqual([[true], false]);
    b.say({ type: 'refused', cmd: c.id, held: true });
    expect([b.asked, c.state, b.core.facts('t2')!.unread, b.failed()]).toEqual([[], 'cancelled', false, []]);
  });

  it('is unread again where they do something else to it', () => {
    const { b, c } = mending();
    b.byHand({ type: 'label', label: 'B', on: true }, ['t2']);
    expect([b.hurried, c.state, b.core.facts('t2')!.unread]).toEqual([[], 'running', true]);
  });
});
