/**
 * The words and the sums of the runs of breakages and of random use
 * (mutate.mjs, parallel.mjs): nothing here starts anything or touches a
 * file, so it is tested by itself (report.test.mjs).
 */

/** The first line that says something, without colours and vitest's rulers (⎯⎯⎯), not too long. */
export function firstLine(text) {
  const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  const line = lines.map((l) => l.trim()).find((l) => l && !l.startsWith('⎯')) ?? 'nothing said';
  return line.length > 160 ? line.slice(0, 159) + '…' : line;
}

/**
 * What a run of the tests (run.mjs) says of the tree at `root`:
 * null when nothing went wrong, else { noticed, by }, and where that is known
 * the `file` of tests, the `test` by its name, and of random use the `one`
 * run that failed. The rule for what counts as noticed is in mutate.mjs.
 */
export function judge(outcome, root) {
  if (outcome.ok) return null;
  const [test] = outcome.failed;
  if (test) {
    const [slow, one, name] = [ranOut(test.text), oneRun(test.name, test.text), test.name.replace(/\s+/g, ' ')];
    return { noticed: true, by: name + (slow ? ' (BY ITS TIME LIMIT)' : ''), ...(test.file ? { file: test.file, test: name } : {}), ...(one ? { one } : {}), ...(slow ? { slow } : {}) };
  }
  const nameless = (text) => `NO TEST NAMED (${firstLine(text)})`;
  if (outcome.unloaded.length) return { noticed: true, by: nameless(outcome.unloaded[0].text), ...(outcome.unloaded[0].file ? { file: outcome.unloaded[0].file } : {}) };
  const ours = outcome.loose.find((e) => fromTree(e.text, root));
  if (ours) return { noticed: true, by: nameless(ours.text) };
  // (`late`: it did not end. Run again it would take as long.)
  return { noticed: false, by: nameless(outcome.loose[0]?.text ?? outcome.died ?? 'vitest failed without a reason'), ...(outcome.late ? { late: true } : {}) };
}

/** A test failed by its time limit alone: that says that it was slow, not that anything is wrong. */
export const ranOut = (text) => /^(Test|Hook) timed out in/.test(text);

/** An error that names a file of the tree itself, not only the tools it runs on. */
const fromTree = (text, root) => text.split('\n').some((l) => l.includes(root) && !l.includes('node_modules'));

/** The verdict on one breakage, from what each suite said of it: [folder, judge(...)]... */
export function verdict(said) {
  const wrong = said.filter(([, j]) => j);
  const list = (some) => some.map(([suite, j]) => `${suite}: ${j.by}`).join(' and by ');
  const caught = wrong.filter(([, j]) => j.noticed);
  const rest = wrong.filter(([, j]) => !j.noticed);
  const text = (caught.length ? 'caught by ' + list(caught) : 'NOT CAUGHT') + (rest.length ? `; does not count: ${list(rest)}` : '');
  return { noticed: caught.length > 0, text };
}

/** The line of breakage number `n`. */
export const line = (n, name, text) => `${String(n).padStart(2)}. ${name}: ${text}`;

/** The last line of a report, `missed` breakages having gone unnoticed. `all`: every one that was asked for was run. */
export const lastLine = (missed, all = true) => (missed ? `\n${missed} went unnoticed.` : all ? '\nEvery breakage was noticed.' : '\nOf those that were run, none went unnoticed.');

/** The report of a whole list, from its results { n, line, noticed } in whatever order they came. */
export function merged(results, all = true) {
  const missed = results.filter((r) => !r.noticed).length;
  return { text: [...[...results].sort((a, b) => a.n - b.n).map((r) => r.line), lastLine(missed, all)].join('\n'), missed };
}

/** How many jobs this many cores and this much free memory (in bytes) carry: see parallel.mjs. */
export const jobsFor = (cores, free) => Math.max(1, Math.min(3, cores - 1, Math.floor(free / 4e9)));

/** "1-12,15" as numbers, those from 1 to `count`; all of them when nothing is asked for. */
export function numbers(asked, count) {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  if (asked === undefined) return all;
  const ranges = asked.split(',').map((part) => {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) throw new Error(`"${asked}" is not a list of numbers like 1-12,15`);
    return [Number(m[1]), Number(m[2] ?? m[1])];
  });
  return all.filter((n) => ranges.some(([a, b]) => n >= a && n <= b));
}

/** "3/10" as [3, 10]: the third of ten parts. */
export function partOf(asked) {
  const m = /^(\d+)\/(\d+)$/.exec(asked);
  const [part, of] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (part < 1 || part > of) throw new Error(`"${asked}" is not a part like 3/10, the third of ten`);
  return [part, of];
}

/** What an entry takes of which nothing is known, in seconds: nothing caught it last time, or it is new, and all the tests have to be run. */
export const UNKNOWN = 150;

/**
 * The tasks of one part, the longest first. Each goes to the part that has the
 * least to do so far, the longest before the others, so that all parts end at
 * about the same time. `secs`: what each took last time (caught.json).
 */
export function dealt(tasks, [part, of], secs = () => UNKNOWN) {
  const all = tasks.map((task, i) => ({ task, i, s: secs(task) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const parts = Array.from({ length: of }, () => ({ s: 0, tasks: [] }));
  for (const { task, s } of all) {
    const least = parts.reduce((a, b) => (b.s < a.s ? b : a));
    least.s += s;
    least.tasks.push(task);
  }
  return parts[part - 1].tasks;
}

/** How much of the end of a test's name is kept: it is to find one test, or a few, and not to be read. */
const KEPT = 60;

/**
 * What caught an entry last time, as caught.json has it:
 * "lib/core/mail.test.ts 4 what a mail says > of itself" is that file of
 * tests, the seconds the entry took, and the test by the end of its name. For
 * random use the one run that failed stands there instead: "one 59,paged".
 */
export function hint(said) {
  const m = /^(\S+) (\d+)(?: (.+))?$/.exec(said ?? '');
  if (!m) return null;
  const one = /^one (\S+)$/.exec(m[3] ?? '')?.[1];
  return { file: m[1], secs: Number(m[2]), ...(one ? { one } : m[3] ? { test: m[3] } : {}) };
}

/** That line for caught.json, from what a run said. */
export const known = ({ file, secs, one, test }) => [file, secs, one ? `one ${one}` : test?.slice(-KEPT).trim()].filter(Boolean).join(' ');

/** What vitest's -t is given for a test, or for the end of its name: it goes by the names with a blank between them, where the reporter says " > ". */
export const pattern = (test) =>
  test
    .trim()
    .split(/\s+/)
    .map((word) => (word === '>' ? '>?' : word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('\\s*') + '$';

/** The same for every test but these: what is left of a run once those that fail anyway are out of it. */
export const allBut = (tests) => `^(?![\\s\\S]*(?:${tests.map(pattern).join('|')}))`;

/** The end of an entry's line in the log: how long it took, and what caught it. */
export const took = (secs, { file, one } = {}) => ` [${Math.max(1, Math.round(secs))} s${file ? `, ${file}` : ''}${file && one ? `, one ${one}` : ''}]`;

/**
 * What the lines of a log say of the entries, in the form of caught.json, on
 * top of what is known. They go by their words, not by their numbers: those
 * move whenever two branches with new entries are joined. One that was caught
 * by nothing is not known any more; one that is caught without a file being
 * named says nothing new.
 */
export function learned(log, before) {
  const out = structuredClone(before);
  const [names, only] = [Object.keys(out), /node lib\/sim\/parallel\.mjs (core|engine|screen)\b/.exec(log)?.[1]];
  for (const l of log.split('\n')) {
    const m = /\[\d+\/\d+\] (?:([a-z]+) )?\s*\d+\. (.*?): (NOT CAUGHT|caught by \S+: )(.*) \[(\d+) s(?:, ([^\s,\]]+))?(?:, one (\S+))?\]\s*$/.exec(l);
    const list = m && (m[1] ?? only);
    if (!list || !names.includes(list)) continue;
    const [, , words, verdict, by, secs, file, one] = m;
    if (verdict === 'NOT CAUGHT') delete out[list][words];
    else if (file) out[list][words] = known({ file, secs, one, test: by.replace(/(; does not count: .*| \(BY ITS TIME LIMIT\)| and by lib\/.*)$/, '') });
  }
  return out;
}

/**
 * The files of tests an entry nothing is known of is given first, one after
 * the other: those that caught others that break the same file, the most
 * often first. `entries`: [words, the file it breaks]... of the list, `says`: what
 * caught.json knows of it. (Random use takes long: its turn comes with the rest.)
 */
export function likely(breaks, entries, says, most = 4) {
  const times = new Map();
  for (const [words, file] of entries) {
    const by = file === breaks && hint(says[words])?.file;
    if (by && !by.includes('random')) times.set(by, (times.get(by) ?? 0) + 1);
  }
  return [...times].sort((a, b) => b[1] - a[1]).slice(0, most).map(([file]) => file);
}

/** Numbers as `--only` takes them: 1,2,3,7 is "1-3,7". */
export function ranges(some) {
  const runs = [];
  for (const n of some) {
    const last = runs.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',');
}

/**
 * What parallel.mjs was asked for on its command line. Null when that is
 * nothing it knows; what cannot go together is refused in words.
 */
export function commandLine(args) {
  const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const [only, part, wrong, minutes] = [option('only'), option('part'), option('wrong'), option('minutes')];
  const list = args.includes('--list');
  const [what, ...rest] = args.filter((a) => a !== '--list' && !/^--(only|part|wrong|minutes)=/.test(a));
  const given = rest.map(Number);
  const [from, count] = what === 'random' ? given.splice(0, 2) : [1, 1];
  const [jobs] = given;
  if (!what || what.startsWith('-') || given.length > 1 || ![from, count, jobs ?? 1, Number(minutes ?? 1)].every((n) => Number.isInteger(n) && n > 0)) return null;
  if (what === 'random' && (only !== undefined || part !== undefined || list)) {
    throw new Error('--only, --part and --list are for the lists of breakages: random use is given its first seed and how many');
  }
  if (only !== undefined && part !== undefined) {
    throw new Error('--only and --part do not go together: --only names the numbers itself, a part is dealt from all of them');
  }
  return { what, from, count, jobs, only, part: part === undefined ? undefined : partOf(part), list, wrong, minutes: minutes && Number(minutes) };
}

/** The seeds from..from+count-1 in parts { from, count }, as even as can be: at least one for each job, none over `most`. */
export function parts(from, count, jobs, most) {
  const many = Math.min(count, Math.max(jobs, Math.ceil(count / most)));
  return Array.from({ length: many }, (_, i) => {
    const [a, b] = [i, i + 1].map((k) => Math.floor((k * count) / many));
    return { from: from + a, count: b - a };
  });
}

/** The seed a failure of the random run names ("seed 59, one page: ..."), or null. */
export const seedOf = (text) => {
  const m = /\bseed (\d+)/.exec(text);
  return m ? Number(m[1]) : null;
};

/** That run by itself, as TIDINGS_ONE takes it ("59,paged"), from the name of the test and what it said. Undefined where it was none of random use. */
export function oneRun(name, text) {
  const seed = /random/.test(name) || /^one run > /.test(name) ? /^(?:Error: )?seed (\d+)(, \d+ rows to a page)?/.exec(firstLine(text)) : null;
  if (!seed) return undefined;
  const has = (words, one) => name.includes(words) || new RegExp(`^one run > seed .*,${one}\\b`).test(name);
  return [seed[1], seed[2] && 'paged', has('best behaviour', 'calm') && 'calm', has('loaded anew', 'reload') && 'reload', has('right-clicks', 'clicks') && 'clicks', has('by way of a search', 'gathers') && 'gathers'].filter(Boolean).join(',');
}
