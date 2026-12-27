/**
 * One run of vitest over a folder of tests, for the scripts beside this
 * file, and what it found (reporter.mjs).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allBut, judge, pattern } from './report.mjs';

const REPORTER = fileURLToPath(new URL('reporter.mjs', import.meta.url));
/** A run that takes this long will not end any more (a breakage can make a loop endless): the tests of a folder, of one file, and one test by itself. */
const LIMIT = { folder: 15 * 60_000, file: 8 * 60_000, one: 3 * 60_000 };
/** How many files of tests one run goes through at once. (Several such runs share the machine; left to itself each of them takes every core.) */
const AT_ONCE = 2;
/**
 * What a single test may take, in ms (vitest's own limit is 5s). The heavy
 * scenes take a second or two, and several times that on a busy machine:
 * with the usual limit they fail there whatever the breakage is, and pass
 * for the test that noticed it.
 */
const TEST_LIMIT = 60_000;

/** The runs going on: each a process group of its own, so that vitest's workers go with it. */
const going = new Map();
const kill = (child) => {
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // It is over already.
  }
};
const forget = (dir) => rmSync(dir, { recursive: true, force: true });
/** No more runs are wanted. */
let stopped = false;
/** Ends every run going on, at once, and leaves nothing of them behind. */
export function stopTests() {
  stopped = true;
  for (const [child, dir] of going) {
    kill(child);
    forget(dir);
  }
}

/**
 * Runs the tests of `suite` in the tree at `root`: { ok, failed, unloaded,
 * loose, died }. `died` says how vitest ended when it did not get to say
 * what it found. `bail`: stop at the first test that fails, there and then:
 * what else is still running is not waited for. `test`: only the test whose
 * name ends like that, `one`: only this run of random use (TIDINGS_ONE).
 * `without`: files of tests that are left out. `but`: tests that are, by the
 * ends of their names.
 */
export function runTests(root, suite, env, { bail = false, test, one, without = [], but = [] } = {}) {
  const limit = test || one ? LIMIT.one : suite.endsWith('.ts') ? LIMIT.file : LIMIT.folder;
  const dir = mkdtempSync(join(tmpdir(), 'tidings-run-'));
  const file = join(dir, 'outcome.json');
  return new Promise((done) => {
    const child = spawn(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', suite, `--reporter=${REPORTER}`, `--testTimeout=${TEST_LIMIT}`, '--minWorkers=1', `--maxWorkers=${AT_ONCE}`, ...without.map((f) => `--exclude=${f}`), ...(test ? ['-t', pattern(test)] : but.length ? ['-t', allBut(but)] : []), ...(bail ? ['--bail=1'] : [])], {
      cwd: root,
      // vitest's own temporary files go the way of the outcome's, also when it is killed.
      env: { ...process.env, ...env, ...(one ? { TIDINGS_ONE: one } : {}), TIDINGS_OUTCOME: file, TIDINGS_AT_ONCE: bail ? '1' : '', TMPDIR: dir },
      stdio: ['ignore', 'ignore', 'pipe'],
      detached: true,
    });
    going.set(child, dir);
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (text) => (said = (said + text).slice(0, 20_000)));
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      kill(child);
    }, limit);
    const seen = bail ? setInterval(() => existsSync(file + '.now') && kill(child), 100) : undefined;
    const over = (code, signal) => {
      clearTimeout(timer);
      clearInterval(seen);
      going.delete(child);
      let found = null;
      try {
        found = JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        // vitest ended before it could write it.
      }
      forget(dir);
      const died = late ? `the run did not end within ${limit / 60_000} minutes` : said.trim() || `vitest ended with ${signal ?? code}`;
      done({ ok: code === 0, failed: [], unloaded: [], loose: [], ...(late ? { late } : {}), ...(found ?? { died }) });
    };
    child.on('error', (e) => over(e.message, null));
    child.on('close', over);
  });
}

/**
 * What a run of the tests says of the tree at `root` (`judge` in report.mjs).
 * One that failed with nothing that the tree has to do with is made once
 * more: on a busy machine vitest gives up now and then, with every test fine.
 */
export async function judged(root, suite, env, how) {
  const j = judge(await runTests(root, suite, env, how), root);
  return j && !j.noticed && !j.late && !stopped ? judge(await runTests(root, suite, env, how), root) : j;
}
