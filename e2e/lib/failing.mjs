// What a browser test says of something that does not hold, for whoever reads it from a machine far
// away: what was expected and what was there (check and until, in v2.mjs), how the page stood at that moment, and
// pictures of it. The pictures go into the folder the script was given (its third argument; one of its own in the
// system's when there is none), each under the name of the script and a few words.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = path.basename(process.argv[1] ?? 'e2e', '.mjs');
let dir = null;
/** The folder for the pictures. (Made when there is one to be kept.) */
export function folder() {
  if (dir) return dir;
  dir = process.argv[4] ? path.resolve(process.argv[4]) : mkdtempSync(path.join(os.tmpdir(), script + '-'));
  mkdirSync(dir, { recursive: true });
  return dir;
}
let n = 0;
/** Where a picture of this goes. */
const place = (words) => path.join(folder(), `${script}-${++n}-${words.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)}.png`);

/** The tabs that are looked at when something does not hold. */
const pages = [];
export const watched = (page) => void pages.push(page);
const front = () => pages.filter((p) => !p.isClosed()).at(-1);

/** The pictures that are being taken, and how many could not be. */
const pending = new Set();
/** A picture of the tab as it is from here on. (The script goes on meanwhile: it is of a moment after what did not hold.) Where it goes, or null with no tab open. */
function photo(words) {
  const page = front();
  if (!page) return null;
  const file = place(words);
  const taken = page.screenshot({ path: file, timeout: 10_000 }).catch((e) => console.log(`     (no picture: ${String(e).split('\n')[0]})`));
  pending.add(taken);
  void taken.then(() => pending.delete(taken));
  return file;
}
/** All pictures are there. */
export const taken = () => Promise.all(pending);

/** The painted frames something was read from: `what`, the array that was read, and the frames, each as [a word for it, the file of its picture (frames.mjs)]. */
const films = new WeakMap();
export const filmed = (what, frames) => {
  films.set(what, frames);
  return what;
};
/** The frames behind `got`, wherever in it they are. */
function framesOf(got) {
  if (typeof got !== 'object' || got === null) return [];
  return films.get(got) ?? Object.values(got).flatMap(framesOf);
}
/** Frames are kept as files, to be looked at: each [a word for it, its file]. Where they are. */
export const keep = (words, frames) =>
  frames.map(([word, file]) => {
    const at = place(`${words} ${word}`);
    writeFileSync(at, file);
    return at;
  });

/** The frames that were read last (frames.mjs), for a check that does not say which of them it goes by. */
let last = [];
export const lately = (files) => {
  if (files.length) last = files;
};
/** Some of them, from the first to the last: each once, however many checks go by them. */
function some() {
  const all = last;
  last = [];
  const n = Math.min(6, all.length);
  return Array.from({ length: n }, (_, i) => Math.round((i * (all.length - 1)) / Math.max(1, n - 1))).map((i) => [`frame ${i + 1} of ${all.length}`, all[i]]);
}

/** The pictures of what does not hold are said: of the tab, and of the frames `got` was read from. Not known which those are: some of the last ones that were read at all. */
export function show(what, got) {
  const own = framesOf(got);
  const files = [...keep(what, own.length ? own : some()), photo(what)].filter(Boolean);
  if (files.length) console.log(`     pictures: ${files.join(', ')}`);
}

/** How the tab stands, in words: what is on show, the rows, the panel, the email that is up, Gmail's address, and what Gmail was told last. */
async function stands() {
  const page = front();
  if (!page) return 'no tab is open';
  const look = page.evaluate(() => {
    const q = (s, root = document) => root?.querySelector(s) ?? null;
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const id = (r) => r.getAttribute('data-tidings-row');
    return {
      stage: document.documentElement.getAttribute('data-tidings-stage'),
      panel: document.documentElement.getAttribute('data-tidings-panel'),
      header: q('h1', q('#tidings-list > .tidings-head')?.shadowRoot)?.textContent ?? null,
      rows: rows.length,
      cursor: rows.filter((r) => r.classList.contains('btb')).map(id).join(),
      email: q('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null,
      address: location.hash,
      steps: history.length,
      gmail: window.gmail ? { onShow: window.gmail.onShow, up: window.gmail.opened, did: window.gmail.did.slice(-3).map((d) => [d.op.type, ...d.ids].join(' ')) } : null,
      notice: q('.b8.UC.bAp .bAq')?.textContent ?? null,
    };
  });
  const late = new Promise((then) => setTimeout(then, 5_000, 'the tab does not answer').unref());
  return Promise.race([look.then(JSON.stringify, (e) => String(e).split('\n')[0]), late]);
}

/** The last check that was made, for a script that hangs behind it (check, in v2.mjs). */
let made = null;
export const after = (what) => void (made = what);

const halted = async (why) => {
  try {
    console.log(`FAIL ${script} came to a halt${why}`);
    console.log(`     the tab: ${await stands()}`);
    show('came to a halt');
    await Promise.race([taken(), new Promise((then) => setTimeout(then, 12_000))]);
  } finally {
    process.exit(1);
  }
};
// A script that comes to a halt says all that too. (Node hands every error nobody caught to this.)
process.on('uncaughtException', (e) => halted(`: ${e?.stack ?? e}`));
// And one that hangs, when run-all.mjs has waited long enough for it. (Not by SIGTERM: Playwright closes the browser at that.)
process.once('SIGUSR2', () => halted(`, and hangs ${made === null ? 'before its first check' : `after the check "${made}"`}`));
