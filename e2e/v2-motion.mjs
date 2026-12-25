// The motion of our own list, as it is painted (the new structure, on Gmail's page as it was seen live:
// e2e/lib/v2.mjs): a row that leaves fades aside while the rows below it glide up over its place, and a row
// that comes back has them make room. What the page says of itself is where the rows stand, which is where
// they end up from the first moment on; where they show is read from the frames (e2e/lib/frames.mjs). Each of
// our rows carries a small patch in a colour of its own, put there by the test, so that a frame tells which row
// shows where. An undrawn row has no patch: a frame with an empty row in it is one with a patch missing.
// For e and z in the wide list, in the narrow one beside an email, at the end of a list scrolled all the way
// down, for several rows at once, and for a second key in the middle of a motion:
// - in every frame each row is at its old place, at its new one, or between them, and goes one way only;
// - in every frame the rows fill the list as far as it did before and does after, with no row missing and no
//   gap but the place the leaving row gives up;
// - there are frames with the rows on their way: they do not jump;
// - the last frame is, pixel for pixel, the list as it is drawn for a user who asked for no motion, where no
//   frame has a row on its way.
// And z while the row is still on its way out turns it round where it shows: it does not go first and then come in.
// And with the email on show beside the list archived: while the rows glide, and when the next email comes up in
// the middle of a motion, the reader shows in every frame the email that was up, nothing, or the next one, each
// laid out as it is at rest (lib/engine/reader.ts): so too when the first one is opened, and whether Gmail's reader
// starts an email 46px in or 72px. An email is never seen moving to its place.
// Nothing here goes by how long a motion takes: a busy machine paints fewer frames of it, and hands on fewer still.
// node e2e/v2-motion.mjs <extension dir> <the old stand-in page> <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng, record } from './lib/frames.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const out = process.argv[4] ?? '.';
mkdirSync(out, { recursive: true });
const b = await launch(ext);
const N = 40;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
/** The colour of a row's patch, and the row a colour is of. */
const colour = (n) => [n * 6, 255 - n * 6, 200];
const rowOf = (r, g, bl) => (bl === 200 && r % 6 === 0 && r + g === 255 && r > 0 && r / 6 <= N ? r / 6 : null);
/**
 * Gmail's notice of a change is not painted: it comes up over the rows at the lower left, 0.1 to 1.8s after the key
 * (lib/fakepage/page.ts), so that it is in one picture of the same list and not in the next. It is there all the
 * same, for our code to find and its Undo to be pressed; and the rows under it are looked at too. (Once it is out of
 * sight the stand-in page leaves its words in it, which then push the whole page down: on the real one it is empty.)
 */
const NO_NOTICE = 'div.b8 { opacity: 0 !important; } div.b8:not(.bAp) div.vh { display: none; }';
/**
 * The list has square corners here. The window cuts its last row off, with letters under the round corner, and the
 * browser draws that corner in one of two ways that differ by a hair: always in the one while nothing has moved, and
 * after a motion now and then still in the other, with nothing of the motion left in the page. On white that is a
 * shade, but on the edge of a letter smoothed in colour it was 23 of 255 in one pixel. Nothing of our rows is in it,
 * and how round the corners are is looked at in e2e/v2-layout.mjs.
 */
const SQUARE = '#tidings-list, div.nH.bkK > div.nH { border-radius: 0 !important; }';
const CSS = NO_NOTICE + '\n' + SQUARE + '\n' + MAILS.map((_, i) => `[data-tidings-row="${idOf(i + 1)}"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: rgb(${colour(i + 1)}); }`).join('\n');

const page = await b.ctx.newPage();
const rec = await record(page);
const press = (key) => page.keyboard.press(key);
const rest = () => page.waitForTimeout(700);
async function open(setup = {}, css = CSS) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, css));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest();
}

/** Our list as it stands on the page: the part in sight, how high a row is, and where the patches are looked for. */
const place = () =>
  page.evaluate(() => {
    const host = document.getElementById('tidings-list');
    const s = host.querySelector('.tf');
    const box = s.getBoundingClientRect();
    const row = host.querySelector('[data-tidings-row]');
    const cell = row.querySelector('td.yX').getBoundingClientRect();
    return { top: box.top, bottom: box.top + s.clientHeight, left: box.left, right: box.right, high: row.getBoundingClientRect().height, x: cell.left + 120, wide: innerWidth };
  });
/** Where each row shows in a frame: the top of its patch, px down the page, for the patches that are whole. */
function patches(png, at) {
  const k = png.width / at.wide;
  const x = Math.round(at.x * k);
  const out = new Map();
  let run = 0;
  let last = null;
  for (let y = Math.round(at.top * k); y <= Math.round(at.bottom * k) && y < png.height; y++) {
    const i = (y * png.width + x) * png.channels;
    const n = y < Math.round(at.bottom * k) ? rowOf(png.data[i], png.data[i + 1], png.data[i + 2]) : null;
    if (n !== last) {
      // (Whole but for a pixel at its edges, where it stands between two.)
      if (last !== null && run >= 8 * k) out.set(last, (y - run) / k);
      run = 0;
      last = n;
    }
    run++;
  }
  return out;
}
const shot = async () => decodePng(await page.screenshot());
/** The list in a picture, for one to be held against another: its pixels (red, green, blue), and where on the page it stands. */
function cutOut(png, at) {
  const [left, top, right, bottom] = [at.left, at.top, at.right, at.bottom].map(Math.round);
  const cut = { left, top, width: right - left, height: bottom - top, data: Buffer.alloc((right - left) * (bottom - top) * 3) };
  let o = 0;
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) for (let c = 0; c < 3; c++) cut.data[o++] = png.data[(y * png.width + x) * png.channels + c];
  return cut;
}
/**
 * What tells two pictures of the list apart: nothing ('') when they are the same, or where and how much they differ.
 * (The browser smooths the edges of letters and corners a shade differently from one time to the next.)
 */
function apart(p, q) {
  const box = (c) => `${c.width}x${c.height} at ${c.left},${c.top}`;
  if (box(p) !== box(q)) return `the list is ${box(p)}, not ${box(q)}`;
  let [many, most, x0, y0, x1, y1] = [0, 0, Infinity, Infinity, -1, -1];
  for (let i = 0; i < p.data.length; i += 3) {
    const d = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
    if (d <= 16) continue;
    const [x, y] = [(i / 3) % p.width, Math.floor(i / 3 / p.width)];
    [many, most, x0, y0, x1, y1] = [many + 1, Math.max(most, d), Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return many ? `${many} px differ, by up to ${most}, in ${x1 - x0 + 1}x${y1 - y0 + 1} at ${p.left + x0},${p.top + y0} of the page (${x0},${y0} of the list)` : '';
}

/** What is wrong with the frames of a step from `was` to `is` (where the rows showed before and after it). `between`: how many have rows on their way. */
function read(frames, at, was, is, lone) {
  const wrong = [];
  let between = 0;
  const before = new Map();
  const stay = [...new Set([...was.keys(), ...is.keys()])].filter((n) => !lone.includes(n));
  frames.forEach((f, i) => {
    const now = patches(f, at);
    let moving = false;
    for (const [n, y] of now) {
      if (lone.includes(n)) continue;
      const [a, z] = [was.get(n), is.get(n)];
      const [lo, hi] = a === undefined ? [z, Infinity] : z === undefined ? [a, Infinity] : [Math.min(a, z), Math.max(a, z)];
      // (A row that shows before or after only came over the lower edge, or the upper one at the end of a list.)
      const edge = a === undefined || z === undefined;
      if (!edge && (y < lo - 1.1 || y > hi + 1.1)) wrong.push(`frame ${i}: row ${n} at ${y}, not between ${lo} and ${hi}`);
      if (!edge && y > lo + 1.1 && y < hi - 1.1) moving = true;
      const last = before.get(n);
      const way = !edge ? Math.sign(z - a) : 0;
      if (last !== undefined && way && (y - last) * way < -1.1) wrong.push(`frame ${i}: row ${n} went back from ${last} to ${y}`);
      before.set(n, y);
    }
    if (moving) between++;
    // Every row that is in sight before and after shows, and from the first to the last of them there is no hole but one.
    for (const n of stay) if (was.has(n) && is.has(n) && !now.has(n)) wrong.push(`frame ${i}: row ${n} does not show`);
    const ys = [...now].filter(([n]) => !lone.includes(n)).map(([, y]) => y).sort((p, q) => p - q);
    const holes = ys.slice(1).map((y, j) => y - ys[j]).filter((d) => d > at.high + 1.1);
    if (holes.length > Math.max(1, lone.length) || holes.some((d) => d > at.high * (1 + lone.length) + 1.1)) wrong.push(`frame ${i}: holes of ${holes}`);
    // The list is filled down to where it was filled before and after.
    const down = (m) => Math.max(...[...m].filter(([n]) => !lone.includes(n)).map(([, y]) => y));
    const deep = Math.min(down(was), down(is), at.bottom - 14);
    if (Math.max(...ys) + at.high < deep + 1.1) wrong.push(`frame ${i}: nothing below ${Math.max(...ys)}, and the list goes down to ${deep}`);
  });
  if (!frames.length) wrong.push('no frame');
  return { wrong: wrong.slice(0, 4), between };
}

/**
 * The steps, one after another from the same start: first for a user who asked for no motion (the pictures of the list
 * at rest), then with it. A step: [what, the keys, the rows that leave or come back in it, `two`: it is two changes; `still`: no
 * other row moves in it].
 */
async function scene(name, start, steps) {
  const still = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start();
  for (const [what, keys, lone, { two } = {}] of steps) {
    const was = patches(await shot(), await place());
    rec.cut();
    await keys();
    await rest();
    const at = await place();
    const png = await shot();
    still.push(cutOut(png, at));
    const r = read(rec.cut(), at, was, patches(png, at), lone);
    // (Between two keys the rows rest at a place of their own.)
    if (!two) check(`${name}, ${what}, no motion wanted: no row is ever on its way`, r.between, 0);
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // (A machine that is busy with something else may paint no frame between the first and the last: once more then.)
  for (let round = 0; ; round++) {
    await start();
    const got = [];
    for (const [what, keys, lone, { still: stands } = {}] of steps) {
      const was = patches(await shot(), await place());
      rec.cut();
      await keys();
      await rest();
      const at = await place();
      // (The last frame of the motion may have been lost on the way here: e2e/lib/frames.mjs.)
      await rec.now();
      const frames = rec.cut();
      const png = await shot();
      const left = await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-glides], #tidings-list [aria-hidden="true"] tr').length + document.getElementById('tidings-list').getAnimations({ subtree: true }).length);
      got.push({ what, stands, r: read(frames, at, was, patches(png, at), lone), last: cutOut(frames.at(-1), at), stood: cutOut(png, at), left });
    }
    if (got.some((g) => !g.stands && !g.r.between) && round < 2) continue;
    for (const [i, g] of got.entries()) {
      check(`${name}, ${g.what}: every frame has its rows, each on its way or at one of its places`, g.r.wrong, []);
      if (!g.stands) check(`${name}, ${g.what}: there are frames with the rows on their way`, g.r.between > 0, true);
      const differs = apart(g.last, still[i]);
      if (differs) {
        const file = (which) => path.join(out, `${name}, ${g.what}, ${which}.png`.replace(/[ ,]+/g, '-'));
        writeFileSync(file('last frame'), encodePng(g.last));
        writeFileSync(file('without motion'), encodePng(still[i]));
        writeFileSync(file('screenshot after'), encodePng(g.stood));
        // (Which of the two is the odd one: the list as it was photographed right after the last frame tells.)
        console.log(`${name}, ${g.what}: against a screenshot taken right after, the last frame: ${apart(g.last, g.stood) || 'the same'}; the list without motion: ${apart(still[i], g.stood) || 'the same'}`);
      }
      check(`${name}, ${g.what}: the last frame is the list as it is drawn without motion, with nothing left behind`, [differs, g.left], ['', 0]);
    }
    return;
  }
}
const step = (key) => () => press(key);
/** The change before is done with, Gmail's notice for it up: z takes it back in one go. */
const later = (key) => async () => {
  await press(key);
  await page.waitForTimeout(500);
};

await scene(
  'the wide list',
  async () => {
    await open();
    await stageIs(page, 'list');
    for (let i = 0; i < 3; i++) await press('j');
    await rest();
  },
  [
    ['e', later('e'), [N - 3]],
    ['z', later('z'), [N - 3]],
    ['e and e again in the middle of it', async () => {
      await press('e');
      await page.waitForTimeout(110);
      await later('e')();
    }, [N - 3, N - 4], { two: true }],
  ],
);
// ---- z while the row is still leaving ----
await open();
for (let i = 0; i < 3; i++) await press('j');
await rest();
/** How much of the row the user sees at every look at a frame, as [is it back in our list, its opacity, how far aside it is]. */
const watchRow = (id) =>
  page.evaluate((id) => {
    const seen = (window.__row = []);
    const tick = () => {
      if (window.__row !== seen) return;
      const back = document.querySelector(`#tidings-list [data-tidings-row="${id}"]`);
      const el = back ?? document.querySelector('#tidings-list [aria-hidden="true"] tr');
      const cs = el && getComputedStyle(el);
      seen.push([!!back, cs ? Number(cs.opacity) : 0, cs ? parseFloat(cs.translate) || 0 : 32]);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, id);
// (On a busy machine the z may come when the row has all but left: the best of a few goes tells.)
let turn = null;
for (let round = 0; round < 5 && !(turn?.fell < 0.3); round++) {
  await watchRow(idOf(N - 3));
  await press('e');
  await page.waitForTimeout(50);
  await press('z');
  await rest();
  const looks = await page.evaluate(() => window.__row.splice(0));
  const from = looks.findIndex(([back]) => !back);
  const to = looks.findIndex(([back], i) => i > from && back);
  if (from < 0 || to < 0 || looks[to - 1][1] < 0.4) continue;
  const [last, after] = [looks[to - 1], looks.slice(to)];
  turn = { fell: last[1] - Math.min(...after.map((l) => l[1])), aside: Math.max(...after.map((l) => l[2])) - last[2], ends: after.at(-1) };
}
check('z while the row is still leaving: it turns round where it shows, and ends in its place', [turn?.fell < 0.3, turn?.aside < 8, turn?.ends], [true, true, [true, 1, 0]]);
if (process.env.BOXES) console.log(JSON.stringify(turn));

await scene(
  'the wide list, scrolled to its end',
  async () => {
    await open();
    for (let i = 0; i < N; i++) await press('j');
    await rest();
  },
  [
    ['e on the last row', step('e'), [1]],
    // (The list is scrolled for the row at once, and nothing stands below it to make room.)
    ['z', later('z'), [1], { still: true }],
  ],
);
await scene(
  'three ticked rows',
  async () => {
    await open();
    for (const n of [N - 2, N - 4, N - 5]) await page.dispatchEvent(`#tidings-list [data-tidings-row="${idOf(n)}"] .oZ-jc`, 'click');
    await rest();
  },
  [['e', later('e'), [N - 2, N - 4, N - 5]]],
);
await scene(
  'the narrow list beside an email',
  async () => {
    await open({ split: true });
    for (let i = 0; i < 2; i++) await press('j');
    await press('Enter');
    await stageIs(page, 'read-split');
    await page.waitForTimeout(1500);
  },
  [
    ['e on the email being read', later('e'), [N - 2]],
    ['z', later('z'), [N - 2]],
  ],
);

// ---- the email beside the list, while the rows move ----

/** What of Gmail's reader is looked for in a frame, each in a colour of its own, and where it shows: [left, top, right, bottom] in the picture's px. */
const PARTS = { subject: [250, 0, 250], archive: [0, 250, 250], more: [0, 0, 250], chips: [250, 250, 0], text: [250, 120, 0] };
const PARTS_CSS = `h2.hP { background: rgb(${PARTS.subject}); } div.aeH [act="7"] { background: rgb(${PARTS.archive}); } div.aeH .nf { background: rgb(${PARTS.more}); } div.hN { background: rgb(${PARTS.chips}); } div.a3s { background: rgb(${PARTS.text}); }`;
function reader(png) {
  const out = {};
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const i = (y * png.width + x) * png.channels;
      for (const [name, c] of Object.entries(PARTS)) {
        if (Math.abs(png.data[i] - c[0]) > 5 || Math.abs(png.data[i + 1] - c[1]) > 5 || Math.abs(png.data[i + 2] - c[2]) > 5) continue;
        const at = (out[name] ??= [x, y, x, y]);
        at[0] = Math.min(at[0], x);
        at[2] = Math.max(at[2], x);
        at[3] = y;
      }
    }
  }
  return JSON.stringify(out);
}
const NOTHING = '{}';
/** A long subject and a short one in turn, so that the reader is laid out another way for each next email. */
const TURNS = MAILS.map((m, i) => ({ ...m, labels: ['Work'], subject: i % 2 ? 'Short' : 'A subject with enough words in it that it goes on for more than one line in any window we look at here' }));
/** The email `n` up in the reader, and at rest. */
const upNow = async (n) => {
  await until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
  await rest();
  return reader(await shot());
};
const seenIn = (frames) => [...new Set(frames.map(reader))];
/**
 * An email that folds the panel comes in from the right with the page (lib/engine/glide.ts; moment by moment:
 * v2-fold.mjs). By the time it shows in full there is next to nothing left of the way: every part of it is as
 * high as it will be, and 2px to the right at the most.
 */
const comesIn = (frame, place) => {
  const [now, then] = [JSON.parse(frame), JSON.parse(place)];
  return Object.keys(then).every((k) => now[k]?.every((v, i) => (i % 2 ? v === then[k][i] : v >= then[k][i] && v <= then[k][i] + 2)));
};
// (Where Gmail's reader starts an email was seen to differ: e2e/lib/v2.mjs has the one, this the other.)
const starts = {};
for (const [own, css] of [[46, ''], [72, 'div.fake-top, div.bh { padding-left: 72px; }']]) {
  const what = `the reader starting at ${own}`;
  await open({ split: true, mails: TURNS }, PARTS_CSS + css);
  /** What the reader shows for each email when it is opened at rest. */
  const still = {};
  for (const n of [N, N - 1, N - 2, N - 3]) {
    rec.cut();
    await press(n === N ? 'Enter' : 'j');
    still[n] = await upNow(n);
    check(`${what}: in every frame an email that is opened stands in its place, or is not there yet`, seenIn(rec.cut()).filter((v) => ![still[n], still[n + 1], NOTHING].includes(v) && !(n === N && comesIn(v, still[n]))), []);
  }
  starts[own] = still[N];
  check(`${what}: it is laid out another way for a long subject than for a short one`, [still[N] === still[N - 2], still[N - 1] === still[N - 3], still[N] === still[N - 1], Object.keys(JSON.parse(still[N])).length], [true, true, false, 5]);
  await press('k');
  await upNow(N - 2);
  rec.cut();
  await press('e');
  const onE = await upNow(N - 3);
  const inE = seenIn(rec.cut());
  check(`${what}, e on the email being read: in every frame the reader shows that email, nothing, or the next one, each in its place`, inE.filter((v) => ![still[N - 2], still[N - 3], NOTHING].includes(v)), []);
  check(`${what}, e on the email being read: the next one stands as when it is opened from the list`, onE, still[N - 3]);
  // The next email comes up while the rows make room for the one that comes back: pressed in the page, in the step
  // the next one comes on show.
  for (const n of [N - 1, N]) {
    await press('k');
    await upNow(n);
  }
  rec.cut();
  await page.evaluate(() => {
    window.__met = null;
    let left = false;
    const seen = new MutationObserver(() => {
      const at = document.documentElement.getAttribute('data-tidings-stage');
      if (at !== 'read-split') left = true;
      else if (left) {
        seen.disconnect();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, bubbles: true, cancelable: true }));
        window.__met = document.querySelectorAll('#tidings-list [data-tidings-glides]').length > 0;
      }
    });
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tidings-stage'] });
  });
  await press('e');
  const onZ = await upNow(N - 1);
  const inZ = seenIn(rec.cut());
  check(`${what}, z as the next email comes up: the rows glide while it is laid out`, await page.evaluate(() => window.__met), true);
  check(`${what}, z as the next email comes up: in every frame the reader shows an email in its place, or nothing`, inZ.filter((v) => ![still[N], still[N - 1], NOTHING].includes(v)), []);
  check(`${what}, z as the next email comes up: it stays, in its place`, onZ, still[N - 1]);
}
check("an email stands in the same place wherever Gmail's reader starts it", starts[72], starts[46]);

await rec.stop();
report(b.errs);
await b.close();
