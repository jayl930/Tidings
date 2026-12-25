import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { DEFAULT_GROUPING } from './bundles';
import { AWAY } from './byHand';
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
  let before = (): void => {};
  const port: Port = {
    near: () => true,
    kept: () => [],
    act: (cmd, op, ids) => void asked.push(`act ${cmd} ${op.type} ${ids}`),
    undo: (cmd, of) => void asked.push(`undo ${cmd} of ${of}`),
    beforeUndo: () => before(),
    read: (list) => void asked.push(`read ${list}`),
    hurry: () => {},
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
    say,
    rows,
    /** This has happened by the time z is pressed, and is told only then. */
    before: (fn: () => void) => void (before = fn),
    /** The user does this with Gmail itself. */
    byHand: (op: Op, ids: string[], more: { only?: true; takes?: number; stamp?: number } = {}) => {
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
    const seen: string[][] = [];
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

  it('for one of two changes, and nobody can say which: where ours turns out not to stand, it is not made once more, and nothing is said', () => {
    const b = bench();
    const c = b.core.actOn(['t2'], { type: 'label', label: 'B', on: true })!;
    b.say({ type: 'told', cmd: c.id }, { type: 'perhaps', cmds: [c.id, -1] });
    b.asked.length = 0;
    b.say({ type: 'silent', cmd: c.id }, { type: 'rows', list: INBOX, stamp: b.core.mail.tick(), rows: b.rows, complete: true, asked: true });
    expect([b.asked, b.failed(), b.core.facts('t2')!.labels]).toEqual([[`read ${INBOX}`], [], ['A']]);
    expect(b.core.commands.get(c.id)!.state).toBe('failed');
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
