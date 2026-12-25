/**
 * The long checks of the new structure, several at once:
 *
 *   node lib/sim/parallel.mjs <list> [jobs]                  one list of breakages: core, engine, screen, or a file
 *   node lib/sim/parallel.mjs all [jobs]                     the three of them
 *   node lib/sim/parallel.mjs random <from> <count> [jobs]   random use of the whole stack (lib/fakepage/random.test.ts), seed by seed
 *   ... --only=1-12,40                                       only these numbers of each list
 *   ... --part=3/10                                          the third of ten parts of the lists named, for as many machines
 *   ... --list                                               says which entries that would be, and runs nothing
 *   ... --wrong=<file>                                       what went wrong is also added to this file, as soon as it is known
 *
 * The parts together are every entry exactly once, and take about equally
 * long (`dealt` in report.mjs). GitHub's machines take one each:
 * .github/workflows/long-checks.yml.
 *
 * The report and the exit code are those of `node <list>` (mutate.mjs says
 * what counts as noticed); how far it is goes to the error output.
 *
 * Each job works in a copy of the tree of its own, made in the system's
 * temporary directory and removed at the end, also when this is stopped:
 * the tree itself is only read, once, at the start. The packages are not
 * copied: each copy has a node_modules of its own with links to them in it.
 * It is not one link to the whole folder, because vitest keeps the results
 * of its last run in node_modules/.vite and runs the tests that failed then
 * first: shared, one job's breakage would shuffle the tests of the others.
 * (Nothing worse: a file it finds half written it does without.)
 *
 * Not more jobs than the machine carries. By default that is one less than
 * it has cores, three at most: one run of the tests keeps more than one
 * core busy, and a test that is only slow fails by its time limit, which
 * would count as noticing the breakage. And one for every 4 GB of memory
 * free at the start: random use against the page takes that much, and a run
 * the system ends for want of memory says nothing (it does not count as
 * noticing, see mutate.mjs).
 */
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandLine, dealt, firstLine, jobsFor, judge, merged, numbers, parts, ranges, seedOf } from './report.mjs';
import { runTests, stopTests } from './run.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const LISTS = { core: 'lib/sim/mutants.mjs', engine: 'lib/fakepage/mutants.mjs', screen: 'lib/screen/mutants.mjs' };
const RANDOM = 'lib/fakepage/random.test.ts';
/** Seeds in one run of the random test: what they take of memory comes back at the end of a run only (some 1.4 GB for these). */
const SEEDS_AT_ONCE = 5;
/** What one process may take, in MB. Left to itself, node lets a run of random use grow to 5 GB before it tidies up; it needs less than 3. */
const HEAP = 3500;
// Behind whatever is set already: the last one counts.
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=${HEAP}`.trim();

const tell = (text) => console.error(text);
/** Where what went wrong is written down as well (--wrong). A run that is cut short has said there what it found by then. */
let wrongFile;
const note = (text) => wrongFile && appendFileSync(wrongFile, text + '\n');

// ---- the copies ----

/** Where the copies are, once there are any. */
let base = null;
/** The lists running in the copies. */
const running = new Set();

/** Ends whatever still runs, waits for it, and removes the copies. */
async function cleanUp() {
  stopTests();
  await Promise.all(
    [...running].map((child) => {
      child.kill('SIGTERM');
      return new Promise((done) => child.once('close', done));
    }),
  );
  if (base) rmSync(base, { recursive: true, force: true, maxRetries: 5 });
  base = null;
}

let stopping = false;
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await cleanUp();
    process.exit(code);
  });
}

const LEFT_OUT = new Set(['.git', '.output', 'node_modules']);
/** What tools write into node_modules: each copy makes its own. */
const CACHES = new Set(['.vite', '.vite-temp', '.vitest', '.cache']);

function makeCopies(jobs) {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'tidings-copies-')));
  mkdirSync(join(base, 'tmp'));
  return Array.from({ length: jobs }, (_, i) => {
    const root = join(base, String(i + 1));
    mkdirSync(join(root, 'node_modules'), { recursive: true });
    for (const name of readdirSync(ROOT)) if (!LEFT_OUT.has(name)) cpSync(join(ROOT, name), join(root, name), { recursive: true });
    const packages = realpathSync(join(ROOT, 'node_modules'));
    for (const name of readdirSync(packages)) if (!CACHES.has(name)) symlinkSync(join(packages, name), join(root, 'node_modules', name));
    return root;
  });
}

/** Goes through the tasks in order, one at a time in each copy; the results, in the order of the tasks. */
async function share(copies, tasks, work) {
  const results = [];
  let next = 0;
  await Promise.all(
    copies.map(async (root) => {
      while (next < tasks.length && !stopping) {
        const i = next++;
        results[i] = await work(root, tasks[i]);
      }
    }),
  );
  // On its way out: nothing that was cut short is to be reported.
  if (stopping) await new Promise(() => {});
  return results;
}

// ---- the lists of breakages ----

/** Runs a list in a copy; what it printed as data (mutate.mjs, TIDINGS_TELL), line by line. */
function runList(root, list, args, env) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [list, ...args], {
      cwd: root,
      env: { ...process.env, ...env, TIDINGS_ROOT: root, TMPDIR: join(base, 'tmp') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    running.add(child);
    let [out, err] = ['', ''];
    child.stdout.setEncoding('utf8').on('data', (text) => (out += text));
    child.stderr.setEncoding('utf8').on('data', (text) => (err += text));
    child.on('error', fail);
    child.on('close', () => {
      running.delete(child);
      if (stopping) return;
      try {
        const lines = out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
        if (!lines.length) throw new Error('nothing said');
        done(lines);
      } catch {
        fail(new Error(`${list} ${args.join(' ')} did not run: ${err || out}`));
      }
    });
  });
}

/** The path of a list in every copy: one from outside of the tree is put beside mutate.mjs there. */
function place(list, copies) {
  const path = resolve(list);
  if (!existsSync(path)) throw new Error(`there is no list ${list}`);
  const inside = relative(realpathSync(ROOT), realpathSync(path));
  if (!inside.startsWith('..')) return inside;
  const name = 'lib/sim/outside-' + basename(path);
  for (const root of copies) cpSync(path, join(root, name));
  return name;
}

async function breakages(which, jobs, { only, part, list: listOnly }) {
  const copies = makeCopies(listOnly ? 1 : jobs);
  const names = which === 'all' ? Object.keys(LISTS) : [which];
  const lists = [];
  for (const name of names) {
    const path = LISTS[name] ?? place(name, copies);
    const [{ count, suites }] = await runList(copies[0], path, [], { TIDINGS_TELL: 'list' });
    lists.push({ name, path, count, suites });
  }

  const all = lists.flatMap((list) => numbers(only, list.count).map((n) => ({ list, n })));
  if (!all.length) throw new Error('no breakage has such a number');
  const tasks = part ? dealt(all, part) : all;
  if (listOnly) {
    for (const list of lists) console.log(`${list.name}: ${ranges(tasks.filter((t) => t.list === list).map((t) => t.n)) || 'none'}`);
    return 0;
  }

  // The unbroken code, once: a suite that two lists run the same way is run for both.
  const suites = [...new Map(lists.flatMap((l) => l.suites).map((s) => [JSON.stringify(s), s])).values()];
  tell(`${jobs} at once. First the unbroken code: ${suites.map(([s]) => s).join(', ')}`);
  const wrong = (await share(copies, suites, async (root, [suite, env]) => [suite, judge(await runTests(root, suite, env, false), root)])).filter(([, j]) => j);
  if (wrong.length) {
    throw new Error(['The tests fail before anything is broken: fix that first.', ...wrong.map(([s, j]) => `${s}: ${j.by}`)].join('\n'));
  }

  let over = 0;
  const results = await share(copies, tasks, async (root, { list, n }) => {
    const [result] = await runList(root, list.path, [String(n)], { TIDINGS_TELL: 'results', TIDINGS_SKIP_FIRST: '1' });
    tell(`[${++over}/${tasks.length}] ${lists.length > 1 ? list.name + ' ' : ''}${result.line}`);
    if (!result.noticed) note(`${list.name} ${result.line}`);
    return { list, ...result };
  });

  let missed = 0;
  for (const list of lists) {
    const report = merged(results.filter((r) => r.list === list));
    missed += report.missed;
    console.log(lists.length > 1 ? `\n---- ${list.path} ----\n${report.text}` : report.text);
  }
  note(missed ? `${missed} of ${tasks.length} breakages went unnoticed.` : `Every one of ${tasks.length} breakages was noticed.`);
  return missed ? 1 : 0;
}

// ---- random use ----

/**
 * The seeds of one part that fail. The test stops at its first bad seed,
 * so the rest of the part is run again from behind it.
 */
async function sweep(root, part) {
  const bad = new Map();
  const end = part.from + part.count;
  for (let from = part.from; from < end; ) {
    const outcome = await runTests(root, RANDOM, { TIDINGS_FROM: String(from), TIDINGS_PAGE_SEEDS: String(end - from), TIDINGS_ONE: undefined }, false);
    if (outcome.ok) break;
    const seeds = [];
    for (const { name, text } of outcome.failed) {
      const seed = seedOf(firstLine(text));
      const calm = name.includes('best behaviour');
      const paged = /seed \d+, \d+ rows/.test(text);
      const reload = name.includes('loaded anew');
      if (seed !== null) seeds.push(seed);
      bad.set(seed === null ? `${name} ${from}` : [seed, calm, paged, reload].join(), {
        seed: seed ?? from,
        title: seed === null ? `seeds ${from} to ${end - 1}, ${name}` : `seed ${seed}  (TIDINGS_ONE=${seed}${paged ? ',paged' : ''}${calm ? ',calm' : ''}${reload ? ',reload' : ''} npx vitest run lib/fakepage)`,
        text,
      });
    }
    if (!outcome.failed.length) bad.set(`run ${from}`, { seed: from, title: `seeds ${from} to ${end - 1}: the run failed`, text: judge(outcome, root).by });
    if (!seeds.length) break;
    from = Math.min(...seeds) + 1;
  }
  return [...bad.values()];
}

async function random(from, count, jobs) {
  const todo = parts(from, count, jobs, SEEDS_AT_ONCE);
  const copies = makeCopies(Math.min(jobs, todo.length));
  tell(`${copies.length} at once, ${todo.length} parts`);
  let over = 0;
  const bad = (
    await share(copies, todo, async (root, part) => {
      const found = await sweep(root, part);
      tell(`[${++over}/${todo.length}] seeds ${part.from} to ${part.from + part.count - 1}: ${found.length ? `${found.length} failed` : 'fine'}`);
      for (const { title, text } of found) note(`${title}\n    ${firstLine(text)}`);
      return found;
    })
  ).flat();
  bad.sort((a, b) => a.seed - b.seed);
  for (const { title, text } of bad) console.log(`${title}\n${text.split('\n').slice(0, 6).map((l) => '    ' + l).join('\n')}\n`);
  const said = bad.length ? `${bad.length} of the runs of seeds ${from} to ${from + count - 1} failed.` : `Seeds ${from} to ${from + count - 1}: every run is fine.`;
  console.log(said);
  note(said);
  return bad.length ? 1 : 0;
}

// ---- the command line ----

const USAGE = [
  'node lib/sim/parallel.mjs <core|engine|screen|all|file of a list> [jobs] [--only=1-12,40 | --part=3/10] [--list] [--wrong=<file>]',
  'node lib/sim/parallel.mjs random <from> <count> [jobs] [--wrong=<file>]',
].join('\n');

async function main() {
  try {
    const asked = commandLine(process.argv.slice(2));
    if (!asked) {
      console.error(USAGE);
      return 2;
    }
    const { what, from, count, jobs = jobsFor(availableParallelism(), process.availableMemory()) } = asked;
    wrongFile = asked.wrong && resolve(asked.wrong);
    return await (what === 'random' ? random(from, count, jobs) : breakages(what, jobs, asked));
  } catch (e) {
    console.error(e.message);
    note(e.message);
    return 1;
  } finally {
    await cleanUp();
  }
}

const code = await main();
if (!stopping) process.exit(code);
