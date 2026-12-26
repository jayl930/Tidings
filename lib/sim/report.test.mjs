/** The words and the sums of the runs of breakages and of random use (report.mjs). */
import { describe, expect, it } from 'vitest';
import { allBut, commandLine, dealt, hint, jobsFor, judge, known, lastLine, learned, likely, line, merged, numbers, oneRun, partOf, parts, pattern, ranges, ranOut, seedOf, took, UNKNOWN, verdict } from './report.mjs';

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
    expect(judge(outcome({ failed }), ROOT)).toEqual({ noticed: true, by: 'slow (BY ITS TIME LIMIT)', slow: true });
    expect(['Test timed out in 60000ms.', 'Hook timed out in 10ms.', 'expected "Test timed out in 5ms" to be ""'].map(ranOut)).toEqual([true, true, false]);
  });

  it('says which file of tests it was', () => {
    expect(judge(outcome({ failed: [{ name: 'a', text: 'x', file: 'lib/core/mail.test.ts' }] }), ROOT)).toEqual({ noticed: true, by: 'a', file: 'lib/core/mail.test.ts', test: 'a' });
    expect(judge(outcome({ unloaded: [{ name: 'a', text: 'x', file: 'lib/core/mail.test.ts' }] }), ROOT)).toMatchObject({ noticed: true, file: 'lib/core/mail.test.ts' });
  });

  it('says which run of random use it was, so that it can be made by itself', () => {
    const page = (name, text) => oneRun(`random use against the page the engine reads > ${name}`, `${text}: the list is empty\n  1: j`);
    expect(page('Gmail with every habit it has, 12 runs', 'seed 59, 3 rows to a page')).toBe('59,paged');
    expect(page('Gmail on its best behaviour, 12 runs', 'seed 7, one page')).toBe('7,calm');
    expect(page('the tab loaded anew in the middle of it, 12 runs', 'seed 8, 2 rows to a page')).toBe('8,paged,reload');
    expect(page('the user right-clicks rows of our list as well, a few runs', 'seed 1, one page')).toBe('1,clicks');
    expect(oneRun('random keys against the model of Gmail > many conversations changed by way of a search, 38 runs', 'seed 4, 5 rows to a page: x')).toBe('4,paged,gathers');
    // Made by itself it says the same of itself again.
    expect(oneRun('one run > seed 8,paged,reload', 'seed 8, 2 rows to a page: x')).toBe('8,paged,reload');
    expect([oneRun('the list > moves down', 'seed 8, one page: x'), page('a run comes out the same', 'expected 1 to be 2')]).toEqual([undefined, undefined]);
    expect(judge(outcome({ failed: [{ name: 'one run > seed 3', text: 'seed 3, one page: x', file: 'lib/sim/random.test.ts' }] }), ROOT)).toMatchObject({ one: '3' });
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
    // Where the time was over before all were run, it does not say that all were noticed.
    expect(merged([results[0]], false).text).toMatch(/none went unnoticed\.$/);
    expect([merged([]).text, merged([], false).text].map((t) => t.includes('Every'))).toEqual([true, false]);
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

  it('gives every part as many entries as any other, while nothing is known of how long they take', () => {
    const counts = Array.from({ length: 10 }, (_, i) => dealt(entries, [i + 1, 10]).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it('gives every part about as much to do as any other, by what each entry took last time, and the longest first', () => {
    // (Most take some seconds, some a minute, and a few all the tests there are.)
    const secs = (e) => (e.n % 40 === 0 ? UNKNOWN : e.n % 7 === 0 ? 60 : 5 + (e.n % 9));
    const all = Array.from({ length: 10 }, (_, i) => dealt(entries, [i + 1, 10], secs));
    expect(all.flat()).toHaveLength(entries.length);
    const sums = all.map((part) => part.reduce((sum, e) => sum + secs(e), 0));
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThan(15);
    for (const part of all) expect(part.map(secs)).toEqual(part.map(secs).sort((a, b) => b - a));
  });

  it('knows from the logs of the last run what caught an entry and how long that took, by the words of the entry', () => {
    const before = { core: { 'one thing': 'lib/core/a.test.ts 9', 'a third: with a colon': 'lib/core/a.test.ts 9', 'a fourth': 'lib/core/a.test.ts 9 x' }, engine: {}, screen: { another: 'lib/screen/b.test.ts 3' } };
    const log = [
      `2026-12-25T10:00:00Z [1/5] core  2. one thing: caught by lib/core: a mail > says [y]${took(3.6, { file: 'lib/core/mail.test.ts' })}`,
      `[2/5] screen 12. one more: caught by lib/fakepage: random use > every habit${took(0.2, { file: 'lib/fakepage/random.test.ts', one: '59,paged' })}`,
      `[3/5] screen 13. slow: caught by lib/screen: b > c (BY ITS TIME LIMIT)${took(61, { file: 'lib/screen/c.test.ts' })}`,
      // Nothing caught this one: all tests have to be run for it, whatever is said of it from before.
      `[4/5] core  1. a third: with a colon: NOT CAUGHT; does not count: lib/core: z${took(140)}`,
      // Caught, but no file was named (it did not even load): what is known stays.
      `[5/5] core  4. a fourth: caught by lib/core: NO TEST NAMED (x)${took(5)}`,
      '[1/8] seeds 101 to 103: fine',
    ].join('\n');
    expect(learned(log, before)).toEqual({
      core: { 'one thing': 'lib/core/mail.test.ts 4 a mail > says [y]', 'a fourth': 'lib/core/a.test.ts 9 x' },
      engine: {},
      screen: { another: 'lib/screen/b.test.ts 3', 'one more': 'lib/fakepage/random.test.ts 1 one 59,paged', slow: 'lib/screen/c.test.ts 61 b > c' },
    });
    expect(before.core['one thing']).toBe('lib/core/a.test.ts 9');
    // The log of one list names it in the command alone.
    expect(learned(`> node lib/sim/parallel.mjs engine --only=5 1\n[1/1]  5. x: caught by lib/engine: y${took(8, { file: 'lib/engine/d.test.ts' })}`, before).engine).toEqual({ x: 'lib/engine/d.test.ts 8 y' });
    expect(learned(`node lib/sim/parallel.mjs engine: 1 at once\n[1/1]  5. x: caught by lib/engine: y${took(8, { file: 'lib/engine/d.test.ts' })}`, before).engine).toEqual({ x: 'lib/engine/d.test.ts 8 y' });
  });

  it('says of an entry which test caught it, by the end of its name', () => {
    expect([hint('lib/core/mail.test.ts 4'), hint(undefined), hint('nonsense')]).toEqual([{ file: 'lib/core/mail.test.ts', secs: 4 }, null, null]);
    expect(hint('lib/core/mail.test.ts 4 a mail > says')).toEqual({ file: 'lib/core/mail.test.ts', secs: 4, test: 'a mail > says' });
    expect(hint('lib/fakepage/random.test.ts 7 one 59,paged')).toEqual({ file: 'lib/fakepage/random.test.ts', secs: 7, one: '59,paged' });
    const long = `the list > ${'moves '.repeat(30)}down`;
    expect(hint(known({ file: 'lib/a.test.ts', secs: 4, test: long })).test.length).toBeLessThanOrEqual(60);
    // (vitest finds a test by "the list moves down", where the reporter says "the list > moves down".)
    const finds = (test, name) => new RegExp(pattern(test)).test(name);
    expect(finds('the list > moves (a row) down.', 'the list moves (a row) down.')).toBe(true);
    expect(finds(hint(known({ file: 'lib/a.test.ts', secs: 4, test: long })).test, long.replace(' > ', ' '))).toBe(true);
    expect([finds('moves > down', 'moves > down'), finds('moves\n down', 'moves down'), finds('moves', 'moves down')]).toEqual([true, true, false]);
    // (And all but some of them.)
    const left = (name) => new RegExp(allBut(['the list > moves (a row) down', 'stays'])).test(name);
    expect(['the list moves (a row) down', ' the list > moves (a row) down', 'it stays', 'it stays up', 'the list moves'].map(left)).toEqual([false, false, false, true, true]);
  });

  it('gives an entry nothing is known of the files first that caught others that break the same file', () => {
    const entries = [['a', 'x.ts'], ['b', 'x.ts'], ['c', 'x.ts'], ['d', 'x.ts'], ['e', 'y.ts'], ['f', 'x.ts']];
    const says = { a: 'lib/1.test.ts 4', b: 'lib/2.test.ts 4 t', c: 'lib/2.test.ts 4', d: 'lib/random.test.ts 90', e: 'lib/3.test.ts 1' };
    expect(likely('x.ts', entries, says)).toEqual(['lib/2.test.ts', 'lib/1.test.ts']);
    expect([likely('x.ts', entries, says, 1), likely('z.ts', entries, says)]).toEqual([['lib/2.test.ts'], []]);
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

  it('may be given the minutes there are', () => {
    expect(asked('all --part=3/10 2 --minutes=57')).toMatchObject({ jobs: 2, minutes: 57 });
    expect(asked('random 301 20 2 --minutes=25')).toMatchObject({ from: 301, count: 20, minutes: 25 });
    expect([asked('all').minutes, asked('all --minutes=0'), asked('all --minutes=x')]).toEqual([undefined, null, null]);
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
