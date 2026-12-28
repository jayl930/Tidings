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
 *   minute here, see run.mjs). It is run once more by itself: it counts
 *   when it fails again, and "(BY ITS TIME LIMIT)" stands behind it.
 * - No test failed, but the tests could not be loaded (the breakage does
 *   not compile, or throws on import), or our own code threw outside of
 *   any test: "caught by lib/screen: NO TEST NAMED (<the error>)". No test
 *   vouches for such a one, so a better breakage is welcome.
 * - The run failed for any other reason (vitest died or did not end, one
 *   of its workers was lost, or had no time to say how far it is: "Timeout
 *   calling onTaskUpdate"): that says nothing about the breakage and does
 *   not count. It is run once more. If it ends like that again, the next
 *   suites are asked, and the line says "does not count: lib/screen: NO TEST
 *   NAMED (<the error>)".
 *
 * And it only counts when the same is fine with the code as it is: whatever
 * noticed a breakage is run once more, by itself, with the breakage taken out
 * again. So nothing has to be run before the first breakage, and a test that
 * is too slow for the machine, or fails anyway, spoils its own word and not
 * the whole run. A run ends at the first test that fails: where that is one
 * that fails anyway, the others are asked once more without it, and from then on
 * it is left out. (Until 2026-12-26 they were not: one such test kept those behind
 * it from being heard about 27 breakages. Until 2026-12-25 all the tests were run
 * first: four of ten machines did nothing at all, for one test of random use was too
 * slow there.)
 *
 * What caught an entry last time catches it again nearly always: that test
 * alone is run first, two seconds, then its file (TIDINGS_FIRST, a line of
 * caught.json by way of parallel.mjs), then the files that caught others like
 * it (TIDINGS_LIKELY), one at a time, and all the rest only where none of
 * them does. A hint that is out of date costs some seconds and nothing else.
 *
 * TIDINGS_BOTH=1 has every suite say what it thinks of each breakage, and not
 * only the first that notices. For parallel.mjs: TIDINGS_TELL=list prints what
 * the list holds and runs nothing (`stale`: the numbers of the entries whose
 * text is not in the code any more, or is there twice; lib/breakages.test.ts
 * goes by it), TIDINGS_TELL=results prints each result as JSON, TIDINGS_ROOT
 * is the tree to break instead of this one, and TIDINGS_FINE names a file for what was seen to be fine with the code as it
 * is, so that it is asked once for all entries.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hint, lastLine, line, verdict } from './report.mjs';
import { judged, stopTests } from './run.mjs';

const ROOT = process.env.TIDINGS_ROOT ?? fileURLToPath(new URL('../..', import.meta.url));
const TELL = process.env.TIDINGS_TELL;

/**
 * `mutants`: [what goes wrong, file, [text, its replacement]...], run all,
 * or only the numbers given on the command line.
 * `suites`: [folder of tests, what its run is given in the environment]...
 * They are gone through in order, and the first that notices is enough.
 */
export async function mutate(mutants, suites) {
  const count = (text, part) => text.split(part).length - 1;
  const applies = (source, edits) => edits.every(([from]) => count(source, from) === 1);
  if (TELL === 'list') {
    const stale = mutants.flatMap(([, file, ...edits], i) => (existsSync(join(ROOT, file)) && applies(readFileSync(join(ROOT, file), 'utf8'), edits) ? [] : [i + 1]));
    return console.log(JSON.stringify({ count: mutants.length, suites, entries: mutants.map(([name, file]) => [name, file]), stale }));
  }

  const only = process.argv.slice(2).map(Number);

  let restore = () => {};
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    process.on(signal, () => {
      stopTests();
      restore();
      process.exit(code);
    });
  }

  // (Also when it ends by an error, of its own or of whoever imported the list: that alone runs it, in this very tree.)
  process.on('exit', () => restore());

  /** What was seen to be fine with the code as it is, and what was not. */
  const fine = new Map((process.env.TIDINGS_FINE && existsSync(process.env.TIDINGS_FINE) ? readFileSync(process.env.TIDINGS_FINE, 'utf8') : '').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const isFine = async (what, env, how) => {
    const key = JSON.stringify([what, env, how]);
    if (!fine.has(key)) {
      const j = await judged(ROOT, what, env, { ...how, bail: true });
      // (Slow is not wrong. A run that died says nothing, and twice in a row is no accident.)
      fine.set(key, !j ? 'fine' : j.slow ? 'slow' : 'no');
      if (process.env.TIDINGS_FINE) appendFileSync(process.env.TIDINGS_FINE, JSON.stringify([key, fine.get(key)]) + '\n');
    }
    return fine.get(key);
  };

  /** The tests that were seen to fail with nothing broken, by themselves and in their file. */
  const anyway = () => [...fine].filter(([, is]) => is === 'anyway').map(([test]) => test);
  const failsAnyway = (test) => {
    fine.set(test, 'anyway');
    if (process.env.TIDINGS_FINE) appendFileSync(process.env.TIDINGS_FINE, JSON.stringify([test, 'anyway']) + '\n');
  };

  /** What the suites say of the tree with this breakage in it: `broken(true)` puts it in, `broken(false)` takes it out. */
  const ask = async (broken) => {
    const said = [];
    const tell = async (what, env, how = {}) => {
      const but = how.one || how.test ? [] : anyway();
      let j = await judged(ROOT, what, env, { ...how, bail: true, but });
      const itself = j?.one ? { one: j.one } : j?.test ? { test: j.test } : how;
      // (One test alone that does not end: the user's tab would stand still like that.)
      if (j?.late && (how.test || how.one)) j = { noticed: true, by: `${how.test ?? how.one} (IT DOES NOT END)`, file: what, slow: true, ...how };
      else if (j?.slow) j = (await judged(ROOT, j.file ?? what, env, { ...itself, bail: true })) ?? { noticed: false, by: `${j.by}, and not when it was run again` };
      if (!j?.noticed) return j;
      broken(false);
      // By itself first. A test that needs those before it is asked for with them, unless it was alone when it noticed.
      let is = await isFine(j.file ?? what, env, itself);
      if (is === 'no' && j.file && !how.test && !how.one) is = await isFine(j.file, env, {});
      broken(true);
      if (is === 'fine' || (is === 'slow' && !j.slow)) return j;
      // (The run ended with it. Those behind it have not been heard.)
      if (is === 'no' && j.test && !how.one && !how.test && !but.includes(j.test)) return failsAnyway(j.test), tell(what, env, how);
      return { noticed: false, by: `${j.by}, and with nothing broken as well` };
    };
    const its = (file) => file && existsSync(join(ROOT, file)) && suites.find(([suite]) => file.startsWith(suite + '/'));
    const first = hint(process.env.TIDINGS_FIRST);
    const tries = first ? [...(first.one || first.test ? [[first.file, first.one ? { one: first.one } : { test: first.test }]] : []), [first.file, {}]] : [];
    const seen = new Set();
    for (const [file, how] of [...tries, ...(process.env.TIDINGS_LIKELY ?? '').split(',').map((f) => [f, {}])]) {
      const suite = !process.env.TIDINGS_BOTH && !seen.has(file) && its(file);
      if (!suite) continue;
      const j = await tell(file, suite[1], how);
      if (j?.noticed) return { ...verdict([[suite[0], j]]), ...j };
      if (j) said.push([suite[0], j]);
      if (!how.one && !how.test) seen.add(file);
    }
    for (const [suite, env] of suites) {
      const j = await tell(suite, env, { without: [...seen].filter((f) => f.startsWith(suite + '/')) });
      said.push([suite, j]);
      if (j?.noticed && !process.env.TIDINGS_BOTH) break;
    }
    return { ...said.find(([, j]) => j?.noticed)?.[1], ...verdict(said) };
  };

  let missed = 0;
  for (const [i, [name, file, ...edits]] of mutants.entries()) {
    const n = i + 1;
    if (only.length && !only.includes(n)) continue;
    const from = Date.now();
    const path = join(ROOT, file);
    const source = readFileSync(path, 'utf8');
    let result;
    if (!applies(source, edits)) result = { noticed: false, text: 'DOES NOT APPLY ANY MORE' };
    else {
      const wrong = edits.reduce((text, [from, to]) => text.replace(from, () => to), source);
      restore = () => writeFileSync(path, source);
      try {
        writeFileSync(path, wrong);
        result = await ask((is) => writeFileSync(path, is ? wrong : source));
      } finally {
        restore();
        restore = () => {};
      }
    }
    if (!result.noticed) missed++;
    const says = line(n, name, result.text);
    const { noticed, file: by, test, one } = result;
    console.log(TELL === 'results' ? JSON.stringify({ n, line: says, noticed, file: by, test, one, secs: (Date.now() - from) / 1000 }) : says);
  }
  if (TELL !== 'results') console.log(lastLine(missed));
  process.exit(missed ? 1 : 0);
}
