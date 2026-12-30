/**
 * The label log: which changes of a label are written down, and as what. The
 * scenes run on a page made for the test, where the log is read as the
 * options page reads it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Core } from '../core/core';
import { DEFAULT_PANEL } from '../core/panel';
import { applyOp } from '../core/ops';
import { INBOX, type Facts, type Labelled } from '../core/types';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { LabelLog, logKey, MERGE_MS, withChange, type Clock, type LabelChange } from './labelLog';
import { asPrefs, DEFAULT_PREFS } from './stored';

const NOON = Date.UTC(2026, 11, 25, 12);
const MINUTE = 60_000;

const clock: Clock = { now: () => 0, write: (ms) => new Date(ms).toISOString(), read: (w) => Date.parse(w) };
const ABOUT = { subject: 'Plan', from: 'Someone <someone@example.com>', link: 'x' };
const change = (label: string, on: boolean, before: string[], undo = false): Labelled => ({ id: 'thread-f:1', label, on, before, undo });

describe('an entry', () => {
  const add = (log: LabelChange[], c: Labelled, at: number): LabelChange[] => withChange(log, c, ABOUT, at, 10, clock);

  it('goes when the change is taken back, also hours later, and what the mail got from elsewhere meanwhile is not in it', () => {
    const one = add([], change('A', true, ['Z']), NOON);
    expect(one.map((e) => [e.before, e.after, e.added, e.removed])).toEqual([[['Z'], ['A', 'Z'], ['A'], []]]);
    expect(add(one, change('A', false, ['A', 'Filter', 'Z'], true), NOON + 300 * MINUTE)).toEqual([]);
  });

  it('keeps the part that was not taken back', () => {
    const two = add(add([], change('A', true, []), NOON), change('B', true, ['A']), NOON + MINUTE);
    expect(two.map((e) => e.added)).toEqual([['A', 'B']]);
    const back = add(two, change('B', false, ['A', 'B'], true), NOON + 30 * MINUTE);
    expect(back.map((e) => [e.before, e.after, e.added, e.at, e.updated])).toEqual([[[], ['A'], ['A'], clock.write(NOON), clock.write(NOON + 30 * MINUTE)]]);
  });

  it('is not made by taking back a change that is not in the log', () => {
    expect(add([], change('A', false, ['A'], true), NOON)).toEqual([]);
  });

  it('is another one once five minutes have gone by', () => {
    const one = add([], change('A', true, []), NOON);
    expect(add(one, change('B', true, ['A']), NOON + MERGE_MS).length).toBe(2);
    expect(add(one, change('B', true, ['A']), NOON + MERGE_MS - 1).length).toBe(1);
  });
});

/** Browsers of today have a log. So what is written in it stays as it was: what stands here was measured from the code that wrote it first. */
describe('the log a browser has', () => {
  /** One change to a conversation, `min` minutes after noon. */
  type Step = [min: number, id: string, label: string, on: boolean];

  /** The log after these changes, made to mail that had these labels at first. */
  function after(start: Record<string, string[]>, steps: Step[], max?: number): LabelChange[] {
    const mails = new Map(Object.entries(start).map(([id, labels]) => [id, mail(id, labels)]));
    return steps.reduce<LabelChange[]>((log, [min, id, label, on]) => {
      const was = mails.get(id)!;
      mails.set(id, applyOp({ type: 'label', label, on }, was));
      const about = { subject: 'About ' + id, from: 'Someone <someone@example.com>', link: 'https://mail.google.com/mail/u/1/#all/ab' };
      return withChange(log, { id: 'thread-f:' + id, label, on, before: was.labels, undo: false }, about, NOON + min * MINUTE, asPrefs({ logMax: max }).logMax, clock);
    }, []);
  }
  /** An entry in one line: when, whose, which labels before and after, which came and which went. */
  const line = (e: LabelChange): string => `${e.at.slice(11, 16)} ${e.updated.slice(11, 16)} ${e.thread.slice(10)}: ${e.before.join()} > ${e.after.join()} +${e.added.join()} -${e.removed.join()}`;

  it('has its name, and entries with these fields', () => {
    expect(logKey('me@example.com')).toBe('local:labellog:me@example.com');
    expect(after({ 9: ['A', 'Z'] }, [[1, '9', 'A', false], [4, '9', 'B', true]])).toEqual([
      {
        at: '2026-12-25T12:01:00.000Z',
        updated: '2026-12-25T12:04:00.000Z',
        thread: '#thread-f:9',
        subject: 'About 9',
        from: 'Someone <someone@example.com>',
        before: ['A', 'Z'],
        after: ['B', 'Z'],
        added: ['B'],
        removed: ['A'],
        seen: 'live',
        link: 'https://mail.google.com/mail/u/1/#all/ab',
      },
    ]);
  });

  it.each<[string, Record<string, string[]>, Step[], string[], number?]>([
    ['one label on', { a: [] }, [[1, 'a', 'Work', true]], ['12:01 12:01 a:  > Work +Work -']],
    ['one label off', { a: ['Work', 'Home'] }, [[1, 'a', 'Work', false]], ['12:01 12:01 a: Home,Work > Home + -Work']],
    ['A to B, within five minutes', { a: ['A'] }, [[1, 'a', 'A', false], [4, 'a', 'B', true]], ['12:01 12:04 a: A > B +B -A']],
    ['the second part later than that', { a: ['A'] }, [[1, 'a', 'A', false], [6, 'a', 'B', true]], ['12:06 12:06 a:  > B +B -', '12:01 12:01 a: A >  + -A']],
    ['a third part, five minutes after the second', { a: ['A'] }, [[1, 'a', 'A', false], [5, 'a', 'B', true], [9, 'a', 'C', true]], ['12:01 12:09 a: A > B,C +B,C -A']],
    ['put on and taken off again', { a: ['A'] }, [[1, 'a', 'B', true], [2, 'a', 'B', false]], []],
    ['two conversations in turns', { a: ['A'], b: ['Z', 'C'] }, [[1, 'a', 'B', true], [2, 'b', 'A', true], [3, 'a', 'A', false], [4, 'b', 'Z', false]], ['12:02 12:04 b: C,Z > A,C +A -Z', '12:01 12:03 a: A > B +B -A']],
    ['more than are kept', { a: [], b: [], c: [], d: [] }, [[1, 'a', 'X', true], [2, 'b', 'X', true], [3, 'c', 'X', true], [4, 'd', 'X', true]], ['12:04 12:04 d:  > X +X -', '12:03 12:03 c:  > X +X -', '12:02 12:02 b:  > X +X -'], 3],
  ])('%s', (_name, start, steps, lines, max) => {
    expect(after(start, steps, max).map(line)).toEqual(lines);
  });

  it('is gone on with: what stands in it stays, and an entry a moment old takes in the next part of its change', () => {
    const theirs = (more: Partial<LabelChange>): LabelChange => ({ at: '2026-12-25T11:58:00.000Z', updated: '2026-12-25T11:58:00.000Z', thread: '#thread-f:1', subject: 'Plan', from: 'Someone <someone@example.com>', before: ['A'], after: [], added: [], removed: ['A'], seen: 'live', link: 'x', ...more });
    // ('later': found changed since the last visit. Only versions before this one wrote such entries.)
    const found = theirs({ thread: '#thread-f:2', at: '2026-12-01T08:00:00.000Z', updated: '2026-12-01T08:00:00.000Z', seen: 'later' });
    const log = withChange([theirs({}), found], change('B', true, []), ABOUT, NOON, 10, clock);
    expect(log.map(line)).toEqual(['11:58 12:00 1: A > B +B -A', '08:00 08:00 2: A >  + -A']);
    expect(log[1]).toBe(found);
  });

  it('is kept where nobody said otherwise, 3000 entries of it', () => {
    expect([DEFAULT_PREFS.logOn, DEFAULT_PREFS.logMax]).toEqual([true, 3000]);
  });
});

describe('the place it is kept in', () => {
  /** A log whose reads and writes are answered when the test says so. */
  function shelf(value: unknown) {
    const waiting: (() => void)[] = [];
    const s = {
      value,
      writes: 0,
      answer: () => waiting.splice(0).forEach((fn) => fn()),
      kept: {
        read: (_key: string, fn: (v: unknown) => void) => void waiting.push(() => fn(s.value)),
        watch: () => () => {},
        write: (_key: string, v: unknown, done: (kept: boolean) => void) => void waiting.push(() => ((s.value = v), s.writes++, done(true))),
      },
    };
    return s;
  }
  const names = (v: unknown): string[] => (v as LabelChange[]).map((e) => `${e.thread} ${e.added.join()}`);
  const on = (id: string, label: string): Labelled => ({ id, label, on: true, before: [], undo: false });

  it('is read anew for every change: what another tab wrote stays, and what was emptied is not brought back', () => {
    const s = shelf([]);
    const log = new LabelLog(s.kept, clock, () => DEFAULT_PREFS);
    // (Made before anyone knew whose log it is.)
    log.add(on('a', 'A'), ABOUT);
    expect(s.value).toEqual([]);
    log.use(ACCOUNT);
    s.answer();
    log.add(on('b', 'B'), ABOUT);
    log.add(on('c', 'C'), ABOUT);
    s.answer();
    s.answer();
    s.answer();
    expect([names(s.value), s.writes]).toEqual([['#c C', '#b B', '#a A'], 2]);
    s.value = [];
    log.add(on('d', 'D'), ABOUT);
    s.answer();
    s.answer();
    expect(names(s.value)).toEqual(['#d D']);
  });

  it('is not written over when it could not be read, nor for a user who wants no log', () => {
    const s = shelf(undefined);
    const log = new LabelLog(s.kept, clock, () => DEFAULT_PREFS);
    log.use(ACCOUNT);
    log.add(on('a', 'A'), ABOUT);
    s.answer();
    s.answer();
    expect(s.writes).toBe(0);
    const t = shelf([]);
    const none = new LabelLog(t.kept, clock, () => ({ logOn: false, logMax: 10 }));
    none.use(ACCOUNT);
    none.add(on('a', 'A'), ABOUT);
    t.answer();
    t.answer();
    expect(t.writes).toBe(0);
  });
});

describe('what the core says was made', () => {
  const id = 'thread-f:1';
  const f = (labels: string[]): Facts => mail(id, labels);
  /** The change was told to Gmail once, without an answer, and the inbox read after it shows these labels. */
  function told(op: { type: 'label'; label: string; on: boolean }, before: string[], after: string[]) {
    const core = new Core(() => DEFAULT_PANEL);
    core.loaded(INBOX, core.mail.tick(), [f(before)], true, true);
    core.show(INBOX);
    const c = core.act(op)!;
    core.update((cs) => (cs.start(c, [id]), cs.told(c), cs.check(c)));
    expect(core.labelled()).toEqual([]);
    core.loaded(INBOX, core.mail.tick(), [f(after)], true, true);
    return { core, c };
  }

  it('is told once, with the labels of before, when a read of the inbox proves it', () => {
    const { core } = told({ type: 'label', label: 'B', on: true }, ['A'], ['A', 'B']);
    expect(core.labelled()).toEqual([{ id, label: 'B', on: true, before: ['A'], undo: false }]);
    expect(core.labelled()).toEqual([]);
    core.loaded(INBOX, core.mail.tick(), [f(['A', 'B'])], true, true);
    expect(core.labelled()).toEqual([]);
  });

  it('also where Gmail was told, did not show it at first, and has it by the time it is told again', () => {
    const { core, c } = told({ type: 'label', label: 'B', on: true }, ['A'], ['A']);
    expect([core.labelled(), c.state]).toEqual([[], 'queued']);
    core.loaded(INBOX, core.mail.tick(), [f(['A', 'B'])], true, true);
    core.update((cs) => (expect(cs.targets(c)).toEqual([]), cs.skip(c)));
    expect(core.labelled()).toEqual([{ id, label: 'B', on: true, before: ['A'], undo: false }]);
  });

  it('is nothing where the mail had the label already when Gmail was to be told for the first time', () => {
    const core = new Core(() => DEFAULT_PANEL);
    core.loaded(INBOX, core.mail.tick(), [f([])], true, true);
    core.show(INBOX);
    const c = core.act({ type: 'label', label: 'B', on: true })!;
    core.loaded(INBOX, core.mail.tick(), [f(['B'])], true, true);
    core.update((cs) => cs.skip(c));
    expect([c.state, core.labelled()]).toEqual(['done', []]);
  });

  it('is no category: those are no labels', () => {
    const { core } = told({ type: 'label', label: 'Social', on: true }, ['A'], ['A']);
    expect(core.labelled()).toEqual([]);
  });
});

describe('in the tab', () => {
  let world: AppWorld | null = null;
  afterEach(() => {
    world?.dispose();
    world = null;
  });
  const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail('thread-f:' + n, labels, { unread: false, senders: ['Sender ' + n], ...more });

  /** (Gmail's menu lists the labels there are: the last mail has them all.) */
  function start(mails: readonly Facts[], o: AppWorldOptions = {}) {
    const w = (world = appWorld([...mails, m(0, ['A', 'B', 'C', 'D', 'Later'])], { ...o, quirks: { bySelf: 0, ...o.quirks } }));
    w.sched.advance(10_000);
    return {
      w,
      log: () => (w.kept.get(logKey(ACCOUNT)) ?? []) as LabelChange[],
      /** Each entry in short. */
      said: () => ((w.kept.get(logKey(ACCOUNT)) ?? []) as LabelChange[]).map((e) => `${e.thread.slice(10)}: ${e.before.join()} > ${e.after.join()}`),
      later: (ms = 5000) => w.sched.advance(ms),
      label: (label: string, on = true) => (w.app.core.act({ type: 'label', label, on }), w.sched.advance(5000)),
      undo: () => (w.app.core.undo(), w.sched.advance(5000)),
    };
  }

  it('a label put on mail is written down as the options page shows it, once Gmail has made the change and not before', () => {
    const t = start([m(3, ['Work']), m(2), m(1)]);
    t.w.app.core.act({ type: 'label', label: 'Later', on: true });
    expect(t.log()).toEqual([]);
    t.later();
    expect(t.log()).toEqual([
      {
        at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
        updated: expect.any(String),
        thread: '#thread-f:3',
        subject: m(3).subject,
        from: expect.stringMatching(/^Sender 3 <.+@.+>$/),
        before: ['Work'],
        after: ['Later', 'Work'],
        added: ['Later'],
        removed: [],
        seen: 'live',
        link: expect.stringMatching(/^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/0*3$/),
      },
    ]);
  });

  it('one label off and another on is one entry, and z takes it back, a part at a time', () => {
    const t = start([m(3, ['A']), m(2)]);
    t.label('A', false);
    t.label('B');
    expect(t.said()).toEqual(['3: A > B']);
    t.undo();
    expect(t.said()).toEqual(['3: A > ']);
    t.undo();
    expect(t.said()).toEqual([]);
  });

  it('z hours later takes the entry back too', () => {
    const t = start([m(3), m(2)]);
    t.label('B');
    t.later(3 * 3_600_000);
    expect(t.said()).toEqual(['3:  > B']);
    t.undo();
    expect(t.said()).toEqual([]);
  });

  it('several conversations at once have an entry each', () => {
    const t = start([m(3, ['A']), m(2), m(1, ['B'])]);
    for (const id of ['thread-f:3', 'thread-f:2', 'thread-f:1']) t.w.app.core.pick(id);
    t.label('B');
    expect(t.said().sort()).toEqual(['2:  > B', '3: A > A,B']);
  });

  it('mail that is read for the first time, that came with another label or lost one elsewhere is not in it', () => {
    const t = start([m(3, ['A']), m(2, ['B'])]);
    const { gmail } = t.w;
    gmail.arrive(m(4, ['Filter']));
    gmail.box.set('thread-f:3', { ...gmail.box.get('thread-f:3')!, labels: ['A', 'Phone'] });
    gmail.box.set('thread-f:2', { ...gmail.box.get('thread-f:2')!, labels: [] });
    t.w.app.engine.freshen();
    t.later(20_000);
    t.w.app.runner.refresh();
    t.later(20_000);
    expect(['4', '3', '2'].map((n) => t.w.app.core.facts('thread-f:' + n)?.labels)).toEqual([['Filter'], ['A', 'Phone'], []]);
    expect(t.log()).toEqual([]);
  });

  it('a change Gmail did not make is not in it', () => {
    const t = start([m(3), m(2)], { quirks: { dropped: 1 } });
    t.label('B');
    t.later(120_000);
    expect(t.log()).toEqual([]);
  });

  it('nor is anything for a user who turned it off, and it is cut to as many as they keep', () => {
    const t = start([m(3), m(2), m(1)], { prefs: { logMax: 2 } });
    for (const [id, label] of [['3', 'A'], ['2', 'B'], ['1', 'C']] as const) {
      t.w.app.core.actOn(['thread-f:' + id], { type: 'label', label, on: true });
      t.later();
    }
    expect(t.said()).toEqual(['1:  > C', '2:  > B']);
    t.w.kept.setPrefs({ logOn: false });
    t.later();
    t.label('D');
    expect(t.said()).toEqual(['1:  > C', '2:  > B']);
  });

  it('archiving, stars and reading leave nothing in it', () => {
    const t = start([m(3), m(2), m(1)]);
    for (const op of [{ type: 'archive' }, { type: 'star', on: true }, { type: 'read', on: false }] as const) {
      t.w.app.core.act(op);
      t.later();
    }
    expect(t.w.kept.written.filter(([key]) => key === logKey(ACCOUNT))).toEqual([]);
  });
});
