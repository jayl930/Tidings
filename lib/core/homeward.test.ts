/** A trip is short: when it is said that Gmail was away from the email for long enough (Runner.homeward), as requests to a port that answers what the test says. How long that is: lib/screen/stay.ts. In a real browser: e2e/v2-trip-short.mjs. */
import { describe, expect, it } from 'vitest';
import { mail } from '../sim/world';
import { Core } from './core';
import { DEFAULT_PANEL } from './panel';
import type { Port, PortEvent } from './port';
import { Runner } from './runner';
import { INBOX, type ThreadId } from './types';

/** t1 is up, and stars were put on t2 and t3, which Gmail can be told of only away from it. The trip for that has begun. */
function away(quiet = (runner: Runner): void => runner.quiet(true)) {
  const core = new Core(() => DEFAULT_PANEL);
  const calls: string[] = [];
  const says = (what: string) => (...args: unknown[]): void => void calls.push([what, ...args.filter((x) => typeof x === 'string')].join(' '));
  const port = { act: (cmd: number) => void calls.push(`act ${cmd}`), undo: says('undo'), read: says('read'), open: says('open'), close: says('close'), hurry: says('hurry'), near: (ids: ThreadId[]) => ids.every((id) => id === 't1'), kept: () => [] } as unknown as Port;
  const runner = new Runner(core, port);
  const say = (ev: PortEvent): void => runner.handle(ev);
  runner.refresh();
  say({ type: 'rows', list: INBOX, stamp: core.mail.tick(), rows: ['t1', 't2', 't3'].map((id) => mail(id, [], { unread: false })), complete: true, asked: true });
  core.open('t1');
  say({ type: 'opened', id: 't1', asked: true });
  const [a, b] = ['t2', 't3'].map((id) => core.actOn([id], { type: 'star', on: true })!);
  calls.length = 0;
  quiet(runner);
  expect(calls.splice(0)).toEqual([`act ${a!.id}`]);
  say({ type: 'opened', id: null, asked: false });
  const done = (cmd: number): void => (say({ type: 'told', cmd }), say({ type: 'acked', cmd, undo: false }));
  return { core, runner, calls, say, done, a: a!, b: b! };
}

describe('a trip that has taken a while', () => {
  it('begins with nothing more: what is left goes with the next one, which nobody has to touch anything for', () => {
    const { runner, calls, say, done, a, b } = away();
    runner.homeward();
    expect([calls, runner.away]).toEqual([[], true]);
    done(a.id);
    expect([calls.splice(0), runner.away, a.state, b.state]).toEqual([['open t1'], false, 'done', 'queued']);
    say({ type: 'opened', id: 't1', asked: true });
    expect([calls, runner.away]).toEqual([[`act ${b.id}`], true]);
  });

  it('takes as long as it takes in their long rest', () => {
    const { runner, calls, done, a, b } = away((runner) => (runner.quiet(true), runner.rested()));
    runner.homeward();
    done(a.id);
    expect([calls, runner.away]).toEqual([[`act ${b.id}`], true]);
  });

  it('is no matter where nobody looks at the tab', () => {
    const { runner, calls, done, a, b } = away((runner) => (runner.quiet(true), runner.seen(false)));
    runner.homeward();
    done(a.id);
    expect([calls, runner.away]).toEqual([[`act ${b.id}`], true]);
  });

  it('says nothing with Gmail at the email', () => {
    const { runner, calls, say, done, a, b } = away();
    done(a.id);
    done(b.id);
    say({ type: 'opened', id: 't1', asked: true });
    calls.length = 0;
    runner.homeward();
    expect([calls, runner.away]).toEqual([[], false]);
  });
});
