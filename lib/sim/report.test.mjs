/** The words and the sums of the runs of breakages and of random use (report.mjs). */
import { describe, expect, it } from 'vitest';
import { commandLine, dealt, jobsFor, judge, lastLine, line, merged, numbers, partOf, parts, ranges, seedOf, verdict } from './report.mjs';

const ROOT = '/tree';
const outcome = (over) => ({ ok: false, failed: [], unloaded: [], loose: [], ...over });

describe('what a run of the tests says of a breakage', () => {
  it('nothing went wrong', () => expect(judge(outcome({ ok: true }), ROOT)).toBeNull());

  it('a test failed: the first one is named', () => {
    const failed = [{ name: 'the list > moves\n down', text: 'expected 1 to be 2' }, { name: 'another', text: '' }];
    expect(judge(outcome({ failed }), ROOT)).toEqual({ noticed: true, by: 'the list > moves down' });
  });

  it('a test that ran out of time says so', () => {
    const failed = [{ name: 'slow', text: 'Test timed out in 5000ms.\nmore' }];
    expect(judge(outcome({ failed }), ROOT)).toEqual({ noticed: true, by: 'slow (BY ITS TIME LIMIT)' });
  });

  it('tests that cannot be loaded count, without a name', () => {
    const unloaded = [{ name: 'lib/a.test.ts', text: '\n\x1b[31mTransform failed\x1b[39m with 1 error:\n/tree/lib/a.ts:1' }];
    expect(judge(outcome({ unloaded }), ROOT)).toEqual({ noticed: true, by: 'NO TEST NAMED (Transform failed with 1 error:)' });
  });

  it('an error outside of any test counts when it is our own code that threw', () => {
    const ours = { name: '', text: 'Error: x\n at f (/tree/lib/a.ts:1:2)' };
    const tools = { name: '', text: 'Error: Worker exited\n at f (/tree/node_modules/tinypool/index.js:1:2)' };
    expect(judge(outcome({ loose: [tools, ours] }), ROOT)).toEqual({ noticed: true, by: 'NO TEST NAMED (Error: x)' });
    expect(judge(outcome({ loose: [tools] }), ROOT)).toEqual({ noticed: false, by: 'NO TEST NAMED (Error: Worker exited)' });
  });

  it('a run that died does not count', () => {
    expect(judge(outcome({ died: '⎯⎯⎯ Unhandled Rejection ⎯⎯⎯\nError: Channel closed\n' }), ROOT)).toEqual({ noticed: false, by: 'NO TEST NAMED (Error: Channel closed)' });
  });
});

describe('the verdict on a breakage', () => {
  const yes = { noticed: true, by: 'a test' };
  const no = { noticed: false, by: 'NO TEST NAMED (x)' };
  it.each([
    [[['a', null], ['b', null]], false, 'NOT CAUGHT'],
    [[['a', null], ['b', yes]], true, 'caught by b: a test'],
    [[['a', yes], ['b', yes]], true, 'caught by a: a test and by b: a test'],
    [[['a', no], ['b', null]], false, 'NOT CAUGHT; does not count: a: NO TEST NAMED (x)'],
    [[['a', no], ['b', yes]], true, 'caught by b: a test; does not count: a: NO TEST NAMED (x)'],
  ])('%j', (said, noticed, text) => expect(verdict(said)).toEqual({ noticed, text }));
});

describe('the report', () => {
  it('is in the order of the list, whatever came first, and ends as a run in a row does', () => {
    const results = [10, 2, 1].map((n) => ({ n, line: line(n, 'x', 'NOT CAUGHT'), noticed: n !== 2 }));
    expect(merged(results)).toEqual({ missed: 1, text: ' 1. x: NOT CAUGHT\n 2. x: NOT CAUGHT\n10. x: NOT CAUGHT\n\n1 went unnoticed.' });
    expect(merged([results[0]]).text.endsWith(lastLine(0))).toBe(true);
  });
});

describe('the sharing out', () => {
  it('leaves a core free, never takes more than three, and no more than the memory carries', () => {
    expect([1, 2, 3, 4, 16].map((cores) => jobsFor(cores, 64e9))).toEqual([1, 1, 2, 3, 3]);
    expect([1e9, 9e9, 12e9].map((free) => jobsFor(4, free))).toEqual([1, 2, 3]);
  });

  it('reads the numbers asked for', () => {
    expect(numbers(undefined, 3)).toEqual([1, 2, 3]);
    expect(numbers('2-3,5,9-12', 10)).toEqual([2, 3, 5, 9, 10]);
    expect(() => numbers('a', 3)).toThrow('not a list of numbers');
  });

  /** Three lists as they stand one behind the other: 66 entries, 144 and 283. */
  const entries = Object.entries({ core: 66, engine: 144, screen: 283 }).flatMap(([list, count]) => numbers(undefined, count).map((n) => ({ list, n })));

  it.each([1, 3, 10, 40, 600])('of %i parts, together they are every entry exactly once', (of) => {
    const all = Array.from({ length: of }, (_, i) => dealt(entries, [i + 1, of]));
    const names = all.flat().map((e) => `${e.list} ${e.n}`);
    expect(names).toHaveLength(entries.length);
    expect(new Set(names)).toEqual(new Set(entries.map((e) => `${e.list} ${e.n}`)));
  });

  it('gives every part as many of each list as any other, and never the odd ones of all lists to the same part', () => {
    const all = Array.from({ length: 10 }, (_, i) => dealt(entries, [i + 1, 10]));
    for (const list of ['core', 'engine', 'screen']) {
      const counts = all.map((part) => part.filter((e) => e.list === list).length);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
    const counts = all.map((part) => part.length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it('reads which part, and says what is none', () => {
    expect(partOf('3/10')).toEqual([3, 10]);
    expect(partOf('1/1')).toEqual([1, 1]);
    for (const wrong of ['0/10', '11/10', '3', '3/', 'a/b', '1/10/2', '-1/10']) expect(() => partOf(wrong), wrong).toThrow('is not a part like 3/10');
  });

  it('writes numbers down the way --only takes them', () => {
    expect(ranges([1, 2, 3, 7, 9, 10])).toBe('1-3,7,9-10');
    expect(numbers(ranges([3, 13, 23]), 30)).toEqual([3, 13, 23]);
    expect(ranges([])).toBe('');
  });

  it.each([[1, 300, 3, 50], [7, 10, 3, 50], [1, 2, 3, 50], [100, 101, 2, 50]])('every seed is in one part: from %i, %i of them, %i jobs', (from, count, jobs, most) => {
    const all = parts(from, count, jobs, most);
    expect(all.flatMap((p) => Array.from({ length: p.count }, (_, i) => p.from + i))).toEqual(Array.from({ length: count }, (_, i) => from + i));
    expect(all.length).toBeGreaterThanOrEqual(Math.min(jobs, count));
    for (const p of all) expect(p.count > 0 && p.count <= most).toBe(true);
  });

  it('finds the seed a failure names', () => {
    expect(seedOf('Error: seed 59, one page: the list is empty')).toBe(59);
    expect(seedOf('expected 1 to be 2')).toBeNull();
  });
});

describe('the command line', () => {
  const asked = (text) => commandLine(text.split(' ').filter(Boolean));

  it('names a list, or all of them, with how many at once and which entries', () => {
    expect(asked('all --part=3/10 2')).toMatchObject({ what: 'all', part: [3, 10], jobs: 2, only: undefined, list: false });
    expect(asked('screen --part=1/40 --list')).toMatchObject({ what: 'screen', part: [1, 40], jobs: undefined, list: true });
    expect(asked('core 1 --only=3,12-20 --wrong=out.txt')).toMatchObject({ what: 'core', only: '3,12-20', part: undefined, jobs: 1, wrong: 'out.txt' });
  });

  it('gives random use its first seed and how many', () => {
    expect(asked('random 301 300 2')).toMatchObject({ what: 'random', from: 301, count: 300, jobs: 2 });
    expect(asked('random 301 300')).toMatchObject({ from: 301, count: 300, jobs: undefined });
  });

  it('refuses --part together with --only, and either for random use, in words', () => {
    expect(() => asked('all --part=3/10 --only=1-5')).toThrow('--only and --part do not go together');
    expect(() => asked('random 1 20 --part=1/2')).toThrow('are for the lists of breakages');
    expect(() => asked('random 1 20 --list')).toThrow('are for the lists of breakages');
  });

  it.each(['', 'all 0', 'all 1 2', 'all --parts=1/2', '--part=1/2', 'random', 'random 5', 'random 1 0', 'random 1 2 3 4'])('%j makes no sense', (text) => expect(asked(text)).toBeNull());
});
