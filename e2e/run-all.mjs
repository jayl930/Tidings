// Runs every e2e script against the fake Gmail page (fake-gmail.html) with the
// built extension (.output/chrome-mv3, so run `npm run build` first).
// A script fails when it exits non-zero, times out, prints a line "FAIL", or
// reports page errors ("errors [...]" / "errs":[...] not empty).
// Usage: node e2e/run-all.mjs [name ...]   e.g. node e2e/run-all.mjs archive scan
//        node e2e/run-all.mjs --shard=2/4  runs only the 2nd of 4 equal-time parts
//        (CI runs the parts on parallel machines). --list prints the names only. Parts are balanced with the
//        seconds in timings.json; a script missing there counts as 15s. --before=600,0,80,0 says how
//        long each part's machine is busy before its scripts: such a part gets fewer of them.
//        node e2e/run-all.mjs --jobs=2  runs 2 scripts at a time (default 1). Each has its own
//        browser and mostly waits. Too many at once starve the browsers and fail timing checks.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(dir, '../.output/chrome-mv3');
const fixture = path.join(dir, 'fake-gmail.html');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-e2e-'));
// Scripts whose 4th argument is not an output folder.
const noOut = new Set(['log-open']);
const TIMEOUT_MS = 150_000;

const argv = process.argv.slice(2);
const shardArg = argv.find((a) => a.startsWith('--shard='));
const beforeArg = argv.find((a) => a.startsWith('--before='));
const only = argv.filter((a) => !a.startsWith('--'));
const jobs = Number(argv.find((a) => a.startsWith('--jobs='))?.slice('--jobs='.length) ?? 1);
if (!(Number.isInteger(jobs) && jobs >= 1)) {
  console.error('Bad --jobs: use --jobs=N with N >= 1.');
  process.exit(2);
}
// The timings only decide the parts and the order.
const secs = JSON.parse(fs.readFileSync(path.join(dir, 'timings.json'), 'utf8'));
const cost = (name) => secs[name] ?? 15;
const longestFirst = (a, b) => cost(b) - cost(a) || a.localeCompare(b);
let names = fs.readdirSync(dir)
  .filter((f) => f.endsWith('.mjs') && f !== 'run-all.mjs')
  .map((f) => f.slice(0, -4))
  .filter((n) => !only.length || only.includes(n))
  .sort();

if (shardArg) {
  const [k, n] = shardArg.slice('--shard='.length).split('/').map(Number);
  if (!(n >= 1 && k >= 1 && k <= n)) {
    console.error(`Bad ${shardArg}: use --shard=K/N with 1 <= K <= N.`);
    process.exit(2);
  }
  const before = beforeArg ? beforeArg.slice('--before='.length).split(',').map(Number) : Array(n).fill(0);
  if (before.length !== n || !before.every((s) => s >= 0)) {
    console.error(`Bad ${beforeArg}: give the seconds of all ${n} parts.`);
    process.exit(2);
  }
  // Longest first, each to the part with the least time so far. The same
  // inputs always give the same parts, so every script runs in exactly one.
  // (While a part's machine is busy it could have run `jobs` scripts at a time.)
  const parts = before.map((s) => ({ total: s * jobs, names: [] }));
  for (const name of [...names].sort(longestFirst)) {
    const part = parts.reduce((min, p) => (p.total < min.total ? p : min));
    part.total += cost(name);
    part.names.push(name);
  }
  names = parts[k - 1].names.sort();
  console.log(`Part ${k} of ${n}: ${names.length} scripts, about ${parts[k - 1].total - before[k - 1] * jobs}s.`);
}
if (argv.includes('--list')) {
  console.log(names.join('\n'));
  process.exit(0);
}

if (!fs.existsSync(path.join(ext, 'manifest.json'))) {
  console.error(`No build at ${ext}. Run "npm run build" first.`);
  process.exit(2);
}

function run(name) {
  return new Promise((resolve) => {
    const args = [path.join(dir, `${name}.mjs`), ext, fixture];
    if (!noOut.has(name)) args.push(out);
    const start = Date.now();
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
    const timer = setTimeout(() => { log += `\n[run-all] timed out after ${TIMEOUT_MS / 1000}s`; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('close', (code) => {
      clearTimeout(timer);
      const reasons = [];
      if (code !== 0) reasons.push(`exit code ${code}`);
      if (/^FAIL\b/m.test(log)) reasons.push('printed FAIL');
      if (/^errors \[(?!\])/m.test(log) || /"errs":\[(?!\])/.test(log)) reasons.push('page errors');
      resolve({ name, ok: !reasons.length, reasons, log, secs: Math.round((Date.now() - start) / 1000) });
    });
  });
}

let failed = 0;
// Longest first when several run at once, so no long one is left running alone at the end.
const queue = jobs > 1 ? [...names].sort(longestFirst) : [...names];
async function worker() {
  for (let name = queue.shift(); name; name = queue.shift()) {
    const r = await run(name);
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name} (${r.secs}s)${r.ok ? '' : ': ' + r.reasons.join(', ')}`);
    if (!r.ok) { failed++; console.log(r.log.split('\n').map((l) => '     | ' + l).join('\n')); }
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
console.log(`\n${names.length - failed} of ${names.length} e2e scripts passed. Screenshots: ${out}`);
process.exit(failed ? 1 : 0);
