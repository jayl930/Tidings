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
 * null when nothing went wrong, else { noticed, by }.
 * The rule for what counts as noticed is in mutate.mjs.
 */
export function judge(outcome, root) {
  if (outcome.ok) return null;
  const [test] = outcome.failed;
  if (test) return { noticed: true, by: test.name.replace(/\s+/g, ' ') + (/^(Test|Hook) timed out in/.test(test.text) ? ' (BY ITS TIME LIMIT)' : '') };
  const nameless = (text) => `NO TEST NAMED (${firstLine(text)})`;
  if (outcome.unloaded.length) return { noticed: true, by: nameless(outcome.unloaded[0].text) };
  const ours = outcome.loose.find((e) => fromTree(e.text, root));
  if (ours) return { noticed: true, by: nameless(ours.text) };
  return { noticed: false, by: nameless(outcome.loose[0]?.text ?? outcome.died ?? 'vitest failed without a reason') };
}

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

/** The last line of a report, `missed` breakages having gone unnoticed. */
export const lastLine = (missed) => (missed ? `\n${missed} went unnoticed.` : '\nEvery breakage was noticed.');

/** The report of a whole list, from its results { n, line, noticed } in whatever order they came. */
export function merged(results) {
  const missed = results.filter((r) => !r.noticed).length;
  return { text: [...[...results].sort((a, b) => a.n - b.n).map((r) => r.line), lastLine(missed)].join('\n'), missed };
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
