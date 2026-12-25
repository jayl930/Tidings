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
// (What the email beside the list shows meanwhile: v2-motion-email.mjs.)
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
 * same, for our code to find and its Undo to be pressed; and the rows under it are looked at too.
 */
const NO_NOTICE = 'div.b8 { opacity: 0 !important; }';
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
async function open(setup = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, CSS));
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
/**
 * z in the middle of the row's way out, pressed from inside the page, with how the row shows right before it and right
 * after it, in the same step: [is it back in our list, its opacity, how far aside it is]. (By the clock and not by the
 * frames: a busy machine paints its next one when most of the way is over.) Then how it shows until it stands. `spent`: how
 * long ago the page's last frame was when the key had been seen to, ms: right before the key the row shows as it did in that
 * frame, right after it as far on its way as it had come by then. Null: the page was too busy to be there in time.
 */
const turnedRound = (id) =>
  page.evaluate(
    (id) =>
      new Promise((done) => {
        const row = () => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`);
        const look = () => {
          const el = row() ?? document.querySelector('#tidings-list [aria-hidden="true"] tr');
          const cs = el && getComputedStyle(el);
          return [!!row(), cs ? Number(cs.opacity) : 0, cs ? parseFloat(cs.translate) || 0 : 32];
        };
        const wait = () => {
          const before = look();
          if (!before[0] && before[1] < 0.4) return done(null);
          if (before[0] || before[1] > 0.9) return void setTimeout(wait, 3);
          const frame = document.timeline.currentTime;
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, bubbles: true, cancelable: true }));
          const [spent, after, then] = [performance.now() - frame, look(), []];
          const go = () => {
            then.push(look());
            if (then.at(-1)[1] < 1 && then.length < 600) return void requestAnimationFrame(go);
            done({ before, after, then, spent });
          };
          requestAnimationFrame(go);
        };
        wait();
      }),
    id,
  );
// (The quickest of a few goes tells the most: none is needed after one that took two frames.)
let turn = null;
for (let round = 0; round < 12 && !(turn?.spent <= 35); round++) {
  const turning = turnedRound(idOf(N - 3));
  await press('e');
  const one = await turning;
  if (one && !(turn?.spent <= one.spent)) turn = one;
  // (Too late: the row is taken back once it is gone.)
  if (!one) await press('z');
  await rest();
}
/** How far something is that goes by the browser's curve "ease", cubic-bezier(.25, .1, .25, 1), at a part of its time; and the part of its time at which it is that far. */
const at = (p1, p2, s) => 3 * p1 * s * (1 - s) ** 2 + 3 * p2 * s ** 2 * (1 - s) + s ** 3;
const solve = (of, want) => {
  let [low, high] = [0, 1];
  for (let i = 0; i < 40; i++) [low, high] = of((low + high) / 2) < want ? [(low + high) / 2, high] : [low, (low + high) / 2];
  return low;
};
const ease = (x) => at(0.1, 1, solve((s) => at(0.25, 0.25, s), Math.min(1, x)));
const when = (y) => at(0.25, 0.25, solve((s) => at(0.1, 1, s), y));
/**
 * Right after the key it shows as far on its way out as it had come by then, and no further: it fades by that curve in
 * 160 ms. (What a page says of a motion between two frames is as old as the last one, or as new as the next: a frame more
 * at either end.) And it stands no further aside than 32px in 240 ms take it, at most 0.4px a millisecond.
 */
const FRAMES = 34;
const goesOn = turn && turn.after[0] && turn.after[1] <= turn.before[1] + 0.05 && turn.after[1] >= 1 - ease(when(1 - turn.before[1]) + (turn.spent + FRAMES) / 160) - 0.03 && turn.after[2] - turn.before[2] <= 2 + (turn.spent + FRAMES) * 0.4;
const falls = turn ? [turn.after, ...turn.then].filter((l, i, all) => i && l[1] < all[i - 1][1] - 0.01).length : null;
check(
  'z while the row is still leaving: it turns round where it shows, only comes back from there, and ends in its place',
  goesOn && !falls && JSON.stringify(turn.then.at(-1)) === '[true,1,0]' ? 'it does' : { ...turn, then: turn?.then.filter((l, i, all) => i < 3 || i > all.length - 3) },
  'it does',
);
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

await rec.stop();
report(b.errs);
await b.close();
