/** What a trip does for changes Gmail was told of and never answered (runner.ts, "A change Gmail never answered"), as requests to a port that answers what the test says. The whole of it on Gmail's page: lib/app/unanswered.test.ts. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import type { Port, PortEvent } from './port';
import { Runner, SETTLES } from './runner';
import { byId, HOME, INBOX, type Op, type ThreadId } from './types';

const LABEL: Op = { type: 'label', label: 'X', on: true };
const row = (id: ThreadId) => mail(id, [], { unread: false });

/** t1 is up, and `n` others were changed: Gmail was told, and has said nothing. (`told` false: it was not told yet, for they are not at hand.) */
function silent(op: Op, n: number, told = true, unread = false) {
  const core = new Core(() => DEFAULT_PANEL);
  const calls: string[] = [];
  let near = told;
  const says = (what: string) => (...args: unknown[]): void => void calls.push([what, ...args.filter((x) => typeof x === 'string')].join(' '));
  const port = { act: (_: number, o: Op) => void calls.push(`act ${o.type}`), undo: says('undo'), read: says('read'), open: says('open'), close: says('close'), hurry: says('hurry'), near: (ids: ThreadId[]) => near || ids.every((id) => id === 't1'), kept: () => [] } as unknown as Port;
  const runner = new Runner(core, port);
  const say = (ev: PortEvent): void => runner.handle(ev);
  const ids = Array.from({ length: 6 }, (_, i) => `t${i + 1}`);
  runner.refresh();
  say({ type: 'rows', list: INBOX, stamp: core.mail.tick(), rows: ids.map((id) => ({ ...row(id), unread })), complete: true, asked: true });
  core.open('t1');
  say({ type: 'opened', id: 't1', asked: true });
  const c = core.actOn(ids.slice(1, n + 1), op)!;
  near = false;
  if (told) say({ type: 'told', cmd: c.id });
  if (told) say({ type: 'silent', cmd: c.id });
  calls.length = 0;
  return { core, runner, calls, c, say };
}

describe('a trip for a change Gmail never answered', () => {
  it('has Gmail go to its list first, and what a row says there is all it takes', () => {
    const { core, runner, calls, c, say } = silent(LABEL, 1);
    runner.quiet(true);
    expect([calls.splice(0), runner.away]).toEqual([['close'], true]);
    say({ type: 'news', list: INBOX, rows: [{ ...row('t2'), labels: ['X'] }] });
    say({ type: 'opened', id: null, asked: true });
    expect([c.state, calls]).toEqual(['done', ['open t1']]);
    expect(core.view.open).toBe('t1');
  });

  it('has the mail looked at once after that, and where the user cut that short once more', () => {
    const { core, runner, calls, c, say } = silent(LABEL, 1);
    runner.quiet(true);
    say({ type: 'opened', id: null, asked: true });
    expect([calls, runner.away]).toEqual([['close', `read ${byId(['t2'])}`], true]);
    calls.length = 0;
    runner.quiet(false);
    expect(calls.splice(0)).toEqual(['hurry']);
    say({ type: 'rows', list: byId(['t2']), stamp: core.mail.tick(), rows: [], complete: false, asked: true });
    expect([calls.splice(0), c.state]).toEqual([['open t1'], 'checking']);
    say({ type: 'opened', id: 't1', asked: true });
    runner.quiet(true);
    expect(calls.splice(0)).toEqual([`read ${byId(['t2'])}`]);
    say({ type: 'rows', list: byId(['t2']), stamp: core.mail.tick(), rows: [{ ...row('t2'), labels: ['X'] }], complete: false, asked: true });
    expect([c.state, runner.away]).toEqual(['done', false]);
  });

  it('goes no further than the list for one to more mail than a few, or to mail that is unread', () => {
    for (const [n, unread] of [[SETTLES, false], [SETTLES + 1, false], [1, true]] as const) {
      const { runner, calls, c, say } = silent(LABEL, n, true, unread);
      runner.quiet(true);
      say({ type: 'opened', id: null, asked: true });
      expect([calls, c.state], `${n}`).toEqual([['close', n > SETTLES || unread ? 'open t1' : `read ${byId(['t2'])}`], 'checking']);
      if (n <= SETTLES && !unread) continue;
      // And it is not made again.
      say({ type: 'opened', id: 't1', asked: true });
      runner.quiet(false);
      runner.quiet(true);
      expect(calls).toHaveLength(2);
    }
  });

  it('is not made for mail brought back and made unread again in one step, where one notice came for the two, before something else the user did to it waits', () => {
    for (const half of [true, false]) {
      const core = new Core(() => DEFAULT_PANEL);
      const calls: string[] = [];
      const says = (what: string) => (...args: unknown[]): void => void calls.push([what, ...args.filter((x) => typeof x === 'string')].join(' '));
      const port = { act: (n: number, o: Op) => void calls.push(`act ${n} ${o.type}`), also: (n: number, o: Op) => (calls.push(`also ${n} ${o.type}`), true), undo: says('undo'), read: says('read'), open: says('open'), close: says('close'), hurry: says('hurry'), near: () => false, kept: () => [] } as unknown as Port;
      const runner = new Runner(core, port);
      const say = (ev: PortEvent): void => runner.handle(ev);
      runner.refresh();
      say({ type: 'rows', list: INBOX, stamp: core.mail.tick(), rows: [row('t1'), mail('t2')], complete: false, asked: true });
      const gone = core.actOn(['t2'], { type: 'archive' })!;
      say({ type: 'told', cmd: gone.id });
      say({ type: 'acked', cmd: gone.id, undo: false });
      core.open('t1');
      say({ type: 'opened', id: 't1', asked: true });
      core.undo();
      runner.quiet(true);
      // (Not by Gmail's own Undo: its notice is gone.)
      say({ type: 'refused', cmd: 2 });
      expect(calls.splice(0).at(-1)).toBe('act 2 inbox');
      say({ type: 'opened', id: null, asked: false });
      say({ type: 'peeked', id: 't2' });
      expect(calls.splice(0)).toEqual(['also 3 read']);
      for (const cmd of [2, 3]) say({ type: 'told', cmd });
      for (const cmd of [2, 3]) say({ type: 'slow', cmd });
      expect(calls.splice(0)).toEqual(['open t1']);
      say({ type: 'opened', id: 't1', asked: true });
      for (const cmd of [2, 3]) say({ type: 'silent', cmd, ...(half ? { half } : {}) });
      expect(core.commands.open().map((c) => [c.id, c.state])).toEqual([[2, 'checking'], [3, 'checking']]);
      expect([calls.splice(0), runner.away], `half ${half}`).toEqual(half ? [[], false] : [['close'], true]);
      if (!half) continue;
      core.actOn(['t2'], LABEL);
      expect([calls, runner.away]).toEqual([['close'], true]);
    }
  });

  it('is made for those two after all once the user has touched nothing for a long time, and once only', () => {
    const { core, runner, calls, say } = silent({ type: 'read', on: false }, 1);
    // (As it is told of one that went in one step with another.)
    const c = core.commands.open()[0]!;
    c.state = 'sent';
    say({ type: 'silent', cmd: c.id, half: true });
    calls.length = 0;
    runner.quiet(true);
    expect([calls, runner.away]).toEqual([[], false]);
    runner.rested();
    expect([calls.splice(0), runner.away]).toEqual([['close'], true]);
    say({ type: 'opened', id: null, asked: true });
    expect(calls.splice(0)).toEqual(['act read']);
    // It is taken, and Gmail says one thing for it once more.
    say({ type: 'told', cmd: c.id });
    say({ type: 'slow', cmd: c.id });
    say({ type: 'opened', id: 't1', asked: true });
    say({ type: 'silent', cmd: c.id, half: true });
    calls.length = 0;
    runner.quiet(false);
    runner.quiet(true);
    runner.rested();
    expect([calls, runner.away]).toEqual([[], false]);
  });

  it('has a star told once more, for a look at the mail does not tell it', () => {
    const { runner, calls, say } = silent({ type: 'star', on: true }, 1);
    runner.quiet(true);
    say({ type: 'opened', id: null, asked: true });
    expect(calls).toEqual(['close', 'act star']);
  });

  it('sets out once the email that is up has been told all that is for it, but for its archive: that is kept back as long as it is read', () => {
    const { core, runner, calls, say } = silent(LABEL, 1);
    core.actOn(['t1'], { type: 'star', on: true });
    const star = core.commands.open().at(-1)!;
    core.close();
    core.show(HOME, 'list');
    core.open('t1');
    say({ type: 'told', cmd: star.id });
    const label = core.actOn(['t1'], LABEL)!;
    const archive = core.actOn(['t1'], { type: 'archive' })!;
    expect(core.view.open).toBe('t1');
    calls.length = 0;
    runner.quiet(true);
    expect([calls.splice(0), runner.away]).toEqual([[], false]);
    say({ type: 'acked', cmd: star.id, undo: false });
    expect([calls.splice(0), runner.away]).toEqual([['act label'], false]);
    say({ type: 'told', cmd: label.id });
    say({ type: 'acked', cmd: label.id, undo: false });
    expect([calls.splice(0), runner.away, archive.state]).toEqual([['close'], true, 'queued']);
  });
});

describe('a change Gmail could not be told of on a trip', () => {
  it('goes as soon as it can where it only had to rest: nobody has to touch anything for that', () => {
    const { runner, calls, c, say } = silent({ type: 'star', on: true }, 1, false);
    runner.quiet(true);
    expect(calls.splice(0)).toEqual(['act star']);
    say({ type: 'opened', id: null, asked: false });
    say({ type: 'refused', cmd: c.id, held: true, rests: true });
    expect(calls.splice(0)).toEqual(['open t1']);
    say({ type: 'opened', id: 't1', asked: true });
    expect(calls).toEqual([]);
    say({ type: 'rested', cmd: c.id });
    expect(calls).toEqual(['act star']);
  });

  it('goes with the next trip where Gmail went off twice before it could be told that mail is to be unread again: no read tells while an email is up', () => {
    const { core, runner, calls, say } = silent({ type: 'archive' }, 1, false, true);
    runner.quiet(true);
    expect(calls.splice(0)).toEqual(['act archive']);
    say({ type: 'opened', id: null, asked: false });
    say({ type: 'peeked', id: 't2' });
    say({ type: 'told', cmd: 1 });
    say({ type: 'acked', cmd: 1, undo: false });
    expect(calls.splice(0)).toEqual(['act read']);
    const mend = core.commands.get(2)!;
    say({ type: 'refused', cmd: 2, left: true });
    expect([calls.splice(0), mend.state]).toEqual([['act read'], 'running']);
    say({ type: 'refused', cmd: 2, left: true });
    expect([calls.splice(0), mend.state, runner.away]).toEqual([['open t1'], 'queued', false]);
    say({ type: 'opened', id: 't1', asked: true });
    expect([calls, runner.away]).toEqual([['act read'], true]);
  });

  it('is settled on that trip like one it never answered: the list first, and then it is told once more, and not again after that', () => {
    const { core, runner, calls, c, say } = silent({ type: 'star', on: true }, 1, false);
    runner.quiet(true);
    say({ type: 'opened', id: null, asked: false });
    say({ type: 'refused', cmd: c.id });
    expect([calls.splice(0), c.state]).toEqual([['act star', 'act star'], 'running']);
    say({ type: 'refused', cmd: c.id });
    expect([calls.splice(0), c.state]).toEqual([['open t1'], 'checking']);
    say({ type: 'opened', id: 't1', asked: true });
    runner.quiet(false);
    runner.quiet(true);
    expect([calls, core.view.open]).toEqual([[], 't1']);
  });

  it('with an email up from before: a trip sets out for it', () => {
    const { runner, calls, c, say } = silent({ type: 'star', on: true }, 1, false);
    runner.quiet(true);
    say({ type: 'opened', id: null, asked: false });
    runner.quiet(false);
    say({ type: 'refused', cmd: c.id });
    expect([calls.splice(0), c.state]).toEqual([['act star', 'hurry', 'open t1'], 'checking']);
    say({ type: 'opened', id: 't1', asked: true });
    runner.quiet(true);
    expect(calls.splice(0)).toEqual(['close']);
    say({ type: 'opened', id: null, asked: true });
    expect(calls).toEqual(['act star']);
    say({ type: 'told', cmd: c.id });
    say({ type: 'acked', cmd: c.id, undo: false });
    expect(c.state).toBe('done');
  });

  it('waits until the user has touched something where the email that is up cannot be left', () => {
    const { runner, calls, c, say } = silent({ type: 'star', on: true }, 1, false);
    runner.quiet(true);
    say({ type: 'refused', cmd: c.id, held: true });
    expect(calls.splice(0)).toEqual(['act star']);
    runner.quiet(false);
    runner.quiet(true);
    expect(calls).toEqual(['act star']);
  });
});
