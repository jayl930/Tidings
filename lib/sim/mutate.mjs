/**
 * Do the tests bite? The mechanics of it, for the core's list of breakages
 * (lib/sim/mutants.mjs), the engine's (lib/fakepage/mutants.mjs) and the
 * screen's (lib/screen/mutants.mjs): each breakage is a piece of text
 * swapped for another, the tests are run against it until the first one
 * fails, and the breakages that went unnoticed are named.
 *
 * A breakage whose text is no longer in the code counts as a failure: fix
 * its text in the list. The files are put back as they were, also when the
 * run is stopped. Not to be run while the code is being worked on.
 * (parallel.mjs runs the lists in copies of the tree, several at once.)
 *
 * What counts as noticed:
 * - A test failed: "caught by lib/screen: <the first test that failed>".
 *   A test that failed by its time limit alone was not wrong but slow: that
 *   may be the breakage, or a machine with far too much to do (a test has a
 *   minute here, see run.mjs). Its file is run once more by itself: it counts
 *   when it fails again, and "(BY ITS TIME LIMIT)" stands behind it.
 * - No test failed, but the tests could not be loaded (the breakage does
 *   not compile, or throws on import), or our own code threw outside of
 *   any test: "caught by lib/screen: NO TEST NAMED (<the error>)". The
 *   unbroken code loads and is quiet, so this is the breakage's doing and
 *   counts; but no test vouches for it, so a better breakage is welcome.
 * - The run failed for any other reason (vitest died or did not end, one
 *   of its workers was lost, or had no time to say how far it is: "Timeout
 *   calling onTaskUpdate"): that says nothing about the breakage and does
 *   not count. It is run once more. If it ends like that again, the next
 *   suites are asked, and the line says "does not count: lib/screen: NO TEST
 *   NAMED (<the error>)".
 *
 * What caught an entry last time catches it again nearly always: that file of
 * tests alone is run first (TIDINGS_FIRST, from caught.json by way of
 * parallel.mjs), and the suites only where it does not. A hint that is out of
 * date costs a few seconds and nothing else.
 *
 * TIDINGS_SKIP_FIRST=1 leaves out the first run on the unbroken code, for
 * when it was made already. For parallel.mjs: TIDINGS_TELL=list prints what
 * the list holds and runs nothing, TIDINGS_TELL=results prints each result
 * as JSON, and TIDINGS_ROOT is the tree to break instead of this one.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lastLine, line, verdict } from './report.mjs';
import { judged, stopTests } from './run.mjs';

const ROOT = process.env.TIDINGS_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
const TELL = process.env.TIDINGS_TELL;

/**
 * `mutants`: [what goes wrong, file, [text, its replacement]...], run all,
 * or only the numbers given on the command line.
 * `suites`: [folder of tests, what its run is given in the environment]...
 * `every`: each breakage is run against every suite. Otherwise the suites
 * are gone through in order, and the first that notices is enough.
 */
export async function mutate(mutants, suites, every = false) {
  if (TELL === 'list') return console.log(JSON.stringify({ count: mutants.length, suites }));

  const only = process.argv.slice(2).map(Number);
  const count = (text, part) => text.split(part).length - 1;

  let restore = () => {};
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    process.on(signal, () => {
      stopTests();
      restore();
      process.exit(code);
    });
  }

  if (!process.env.TIDINGS_SKIP_FIRST) {
    for (const [suite, env] of suites) {
      const wrong = await judged(ROOT, suite, env, false);
      if (!wrong) continue;
      console.error(`The tests fail before anything is broken: fix that first.\n${suite}: ${wrong.by}`);
      process.exit(1);
    }
  }

  /** What the suites say of the tree as it is now: all of them, or up to the first that notices. */
  const ask = async () => {
    const said = [];
    const tell = async (what, env) => {
      const j = await judged(ROOT, what, env, true);
      if (!j?.slow) return j;
      const again = await judged(ROOT, j.file ?? what, env, true);
      return again ?? { noticed: false, by: `${j.by}, and not when it was run again` };
    };
    const first = process.env.TIDINGS_FIRST;
    const its = first && existsSync(join(ROOT, first)) && suites.find(([suite]) => first.startsWith(suite + '/'));
    if (its) {
      const j = await tell(first, its[1]);
      if (j?.noticed) return { ...verdict([[its[0], j]]), file: j.file };
    }
    for (const [suite, env] of suites) {
      const j = await tell(suite, env);
      said.push([suite, j]);
      if (j?.noticed && !every) break;
    }
    return { ...verdict(said), file: said.find(([, j]) => j?.noticed)?.[1].file };
  };

  let missed = 0;
  for (const [i, [name, file, ...edits]] of mutants.entries()) {
    const n = i + 1;
    if (only.length && !only.includes(n)) continue;
    const from = Date.now();
    const path = join(ROOT, file);
    const source = readFileSync(path, 'utf8');
    let result;
    if (edits.some(([from]) => count(source, from) !== 1)) result = { noticed: false, text: 'DOES NOT APPLY ANY MORE' };
    else {
      restore = () => writeFileSync(path, source);
      try {
        writeFileSync(
          path,
          edits.reduce((text, [from, to]) => text.replace(from, () => to), source),
        );
        result = await ask();
      } finally {
        restore();
        restore = () => {};
      }
    }
    if (!result.noticed) missed++;
    const says = line(n, name, result.text);
    console.log(TELL === 'results' ? JSON.stringify({ n, line: says, noticed: result.noticed, file: result.file, secs: (Date.now() - from) / 1000 }) : says);
  }
  if (TELL !== 'results') console.log(lastLine(missed));
  process.exit(missed ? 1 : 0);
}
