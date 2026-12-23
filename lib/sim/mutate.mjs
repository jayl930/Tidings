/**
 * Do the tests bite? The mechanics of it, for the core's list of breakages
 * (lib/sim/mutants.mjs) and the engine's (lib/fakepage/mutants.mjs): each
 * breakage is a piece of text swapped for another, the tests are run
 * against it, and the breakages that went unnoticed are named.
 *
 * A breakage whose text is no longer in the code counts as a failure: fix
 * its text in the list. The files are put back as they were, also when the
 * run is stopped. Not to be run while the code is being worked on.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * `mutants`: [what goes wrong, file, [text, its replacement]...], run all,
 * or only the numbers given on the command line.
 * `suites`: [folder of tests, what its run is given in the environment]...
 * `every`: each breakage is run against every suite. Otherwise the suites
 * are gone through in order, and the first that notices is enough.
 */
export function mutate(mutants, suites, every = false) {
  const only = process.argv.slice(2).map(Number);
  const count = (text, part) => text.split(part).length - 1;
  const fails = ([suite, env]) => spawnSync('npx', ['vitest', 'run', suite], { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8' }).status !== 0;
  /** The suites that notice the tree as it is now: all of them, or the first that does. */
  const noticing = () => {
    const out = [];
    for (const s of suites) {
      if (!fails(s)) continue;
      out.push(s[0]);
      if (!every) break;
    }
    return out;
  };

  let restore = () => {};
  process.on('SIGINT', () => {
    restore();
    process.exit(130);
  });

  if (suites.some(fails)) {
    console.error('The tests fail before anything is broken: fix that first.');
    process.exit(1);
  }

  let missed = 0;
  mutants.forEach(([name, file, ...edits], i) => {
    if (only.length && !only.includes(i + 1)) return;
    const path = ROOT + file;
    const source = readFileSync(path, 'utf8');
    let verdict;
    if (edits.some(([from]) => count(source, from) !== 1)) verdict = 'DOES NOT APPLY ANY MORE';
    else {
      restore = () => writeFileSync(path, source);
      try {
        writeFileSync(
          path,
          edits.reduce((text, [from, to]) => text.replace(from, () => to), source),
        );
        const by = noticing();
        verdict = by.length ? 'caught by ' + by.join(' and ') : 'NOT CAUGHT';
      } finally {
        restore();
        restore = () => {};
      }
    }
    if (!verdict.startsWith('caught')) missed++;
    console.log(`${String(i + 1).padStart(2)}. ${name}: ${verdict}`);
  });
  console.log(missed ? `\n${missed} went unnoticed.` : '\nEvery breakage was noticed.');
  process.exit(missed ? 1 : 0);
}
