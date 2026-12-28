/**
 * The three lists of breakages (mutants.mjs in lib/sim, lib/fakepage and
 * lib/screen) keep up with the code. That a breakage is noticed only the long
 * checks can say. That its text is still there to be broken is said here, in
 * a moment, to whoever changes the code.
 *
 * (It stands beside the folders and not in one of them: the lists run the
 * tests of the folders against each breakage, and here every one of them would
 * be noticed, for its own text is gone while it is in.)
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const LISTS = { core: 'lib/sim/mutants.mjs', engine: 'lib/fakepage/mutants.mjs', screen: 'lib/screen/mutants.mjs' };

describe.each(Object.entries(LISTS))('the list of breakages %s', (_name, path) => {
  const { entries, stale } = JSON.parse(execFileSync(process.execPath, [path], { cwd: ROOT, env: { ...process.env, TIDINGS_TELL: 'list', TIDINGS_ROOT: ROOT }, encoding: 'utf8', maxBuffer: 1e8 })) as { entries: [string, string][]; stale: number[] };

  it('finds the text of every entry in its file, once', () => {
    expect(entries.length).toBeGreaterThan(100);
    expect(stale.map((n) => `${n}. ${entries[n - 1]!.join(': ')}`)).toEqual([]);
  });

  it('has no two entries of the same words: by those it is known what caught them', () => {
    const words = entries.map(([w]) => w);
    expect(words.filter((w, i) => words.indexOf(w) !== i)).toEqual([]);
  });
});
