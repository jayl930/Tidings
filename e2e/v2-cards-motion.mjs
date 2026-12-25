// The cards of Home in motion, in the new structure (lib/engine/cards.ts, lib/screen/motion.ts), on Gmail's page as it was
// seen live (e2e/lib/v2.mjs), with the extension loaded: every frame the browser paints is looked at. How the cards look
// at rest, beside those of the structure in use, is in e2e/v2-cards.mjs.
// - A row leaves from the middle of a card, from its end, as the only one of its card, and comes back; at the end of a
//   scrolled list; beside an email. In every frame each row and each card is at its old place, at its new one, or
//   between them, and goes one way only; every card has its heading at its upper edge, with nothing before it, its first
//   row 44px under that, and ends 8px under its last row; no row is missing. The last frame is, pixel for pixel, the list
//   as it is drawn for a user who asked for no motion.
// - Where a card closes up over one that leaves, it is in front of it and of its row, name and all; and in the dark
//   theme no frame has the two tints on top of each other.
// - 200 rows in three cards: the list is as long from the start as it is once every row was seen, a step with the
//   keys never moves it further than it takes, and no frame has a row or a heading missing.
// node e2e/v2-cards-motion.mjs <extension dir> <the old stand-in page> <out dir>
import { decodePng, record } from './lib/frames.mjs';
import { apart, cutOut, keeper } from './lib/pictures.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, until } from './lib/v2.mjs';

const save = keeper(process.argv[4] ?? '.');
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const shot = async () => decodePng(await page.screenshot());
/** Gmail's notice of a change is not painted: it comes up over the rows when it likes (e2e/v2-motion.mjs says more). Square corners of the list, for the same reason. */
const PLAIN = 'div.b8 { opacity: 0 !important; } #tidings-list, div.nH.bkK > div.nH { border-radius: 0 !important; }';

/** Home with these cards: [name, the numbers of its conversations]. Each is a section for the label of its name, so all of it is in the inbox and there is nothing to search for. */
async function open({ cards, css = '', ...setup }) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  await b.keep('settings:' + ACCOUNT, { home: cards.map(([name]) => ({ id: name, name, query: `label:${name.toLowerCase()} in:inbox` })) });
  await b.keep('prefs', { hideEmptyPane: false });
  const mails = cards.flatMap(([name, ns]) => ns.map((n) => mail(n, { unread: false, labels: [name] })));
  b.serve(await fakeGmail({ mails, quirks: { bySelf: 0 }, ...setup }, PLAIN + css));
  await page.goto(GMAIL + '#inbox');
  await until(page, ([rows, n]) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === rows && document.querySelectorAll('.tidings-card').length === n, [mails.length, cards.length], 40_000);
  await page.waitForTimeout(700);
  // (The patch on a heading stands exactly above those on the rows: see MARKS.)
  await page.evaluate(() => {
    const [row, head] = ['#tidings-list [data-tidings-row] td.yX', '.tidings-card-head'].map((s) => document.querySelector(s).getBoundingClientRect().left);
    document.documentElement.style.setProperty('--test-patch', `${row + 110 - head}px`);
  });
}

// ---- in motion ----

await page.setViewportSize({ width: 1280, height: 800 });
const N = 40;
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i);
const FOUR = [['First', range(40, 37)], ['Second', [36]], ['Third', range(35, 33)], ['Fourth', range(32, 1)]];
/**
 * What a frame is read by: a patch on each row in a colour of its own, one in each heading, and the cards in a colour
 * nothing else has. (A card that fades has another one: it is not looked for. How it goes is in lib/screen/motion.test.ts.)
 */
const TINT = [0, 130, 70];
const HEADING = [250, 0, 100];
const patchCss = (n) => `[data-tidings-row="${idOf(n)}"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: rgb(${n}, ${255 - n}, 200); }`;
const MARKS = (n) => `
#tidings-list { --tidings-card-tint: rgb(${TINT}) !important; }
/* (Exactly above those on the rows. A row that is leaving has one too, in blue: the next card goes over it, and it must not show in front of that one's heading.) */
#tidings-list [aria-hidden="true"] td.yX::after { content: ""; position: absolute; left: 110px; top: 4px; width: 20px; height: 10px; background: #00f; }
.tidings-card-head::after { content: ""; position: absolute; left: var(--test-patch); top: 17px; width: 20px; height: 10px; background: rgb(${HEADING}); }
${range(n, 1).map(patchCss).join('\n')}`;
const press = (key) => page.keyboard.press(key);
const rest = () => page.waitForTimeout(700);
/** Where a frame is looked at: the part of our list in sight, and the columns the patches, the headings and the cards are looked for in. */
const place = () =>
  page.evaluate(() => {
    const s = document.querySelector('#tidings-list .tf');
    const at = s.getBoundingClientRect();
    const row = s.querySelector('[data-tidings-row]');
    const patch = row.querySelector('td.yX').getBoundingClientRect().left + 120;
    return { top: at.top, bottom: at.top + s.clientHeight, left: at.left, right: at.left + s.clientWidth, high: row.getBoundingClientRect().height, row: patch, head: patch, card: at.left + 21 };
  });
/** The runs of one colour down a column of a picture: [what `of` makes of the colour, top, bottom]. */
function runs(png, x, at, of) {
  const all = [];
  let last = null;
  let from = 0;
  for (let y = Math.round(at.top); y <= Math.round(at.bottom); y++) {
    const i = (y * png.width + Math.round(x)) * png.channels;
    const is = y < Math.round(at.bottom) ? of(png.data[i], png.data[i + 1], png.data[i + 2]) : null;
    if (is === last) continue;
    if (last !== null) all.push([last, from, y]);
    [last, from] = [is, y];
  }
  return all;
}
const near = (c) => (r, g, bl) => (Math.abs(r - c[0]) < 4 && Math.abs(g - c[1]) < 4 && Math.abs(bl - c[2]) < 4 ? 1 : null);
/** What a picture shows: where each row's patch is (the whole ones), where the headings are, and the cards from top to bottom. */
function read(png, at) {
  const rows = new Map(runs(png, at.row, at, (r, g, bl) => (bl === 200 && r + g === 255 && r > 0 ? r : null)).filter(([, t, d]) => d - t >= 8).map(([n, t]) => [n, t]));
  const heads = runs(png, at.head, at, near(HEADING)).filter(([, t, d]) => d - t >= 8).map(([, t]) => t);
  const cards = runs(png, at.card, at, near(TINT)).filter(([, t, d]) => d - t >= 8).map(([, t, d]) => [t, d]);
  return { rows, heads, cards };
}
/**
 * From the upper edge of a card to its heading and to the patch of its first row, and from the patch of its last row to
 * the lower edge. (The patch is 14px down its row. In that column the round corner takes 4.4px off a card at either end.)
 */
const OF = { head: 17 - 4.4, first: 44 + 14 - 4.4, last: (high) => high - 14 + 8 - 4.4 };
/**
 * The corners of the cards in the cut of our list, for two pictures to be held against each other without them: once
 * something has moved the browser smooths a round corner a shade differently. (How round they are: e2e/v2-cards.mjs.)
 */
const corners = (cards, at) =>
  cards.flatMap(([top, end]) => [top - 4.4, end + 4.4].flatMap((y) => [16, Math.round(at.right - at.left) - 34].map((x) => [x, y - at.top - 8, x + 18, y - at.top + 8])));
const close = (a, z, by = 1.7) => Math.abs(a - z) <= by;
/**
 * What is wrong with a frame on the way from `was` to `is`, for the rows, the cards and their headings. `lone`: the
 * rows that leave or come back.
 */
function wrongIn(f, at, was, is, lone, before) {
  const wrong = [];
  let moving = false;
  // The rows that end up at an edge of their card, or come from there, because the one at the edge leaves or comes back.
  const next = FOUR.filter(([, ns]) => lone.includes(ns[0])).map(([, ns]) => ns[1]);
  const above = FOUR.filter(([, ns]) => lone.includes(ns.at(-1))).map(([, ns]) => ns.at(-2));
  for (const [n, y] of f.rows) {
    if (lone.includes(n)) continue;
    const [a, z] = [was.rows.get(n), is.rows.get(n)];
    if (a === undefined || z === undefined) continue;
    if (y < Math.min(a, z) - 1.1 || y > Math.max(a, z) + 1.1) wrong.push(`row ${n} at ${y}, not between ${a} and ${z}`);
    if (y > Math.min(a, z) + 1.1 && y < Math.max(a, z) - 1.1) moving = true;
    const last = before.get(n);
    if (last !== undefined && a !== z && (y - last) * Math.sign(z - a) < -1.1) wrong.push(`row ${n} went back from ${last} to ${y}`);
    before.set(n, y);
  }
  for (const n of was.rows.keys()) if (is.rows.has(n) && !f.rows.has(n) && !lone.includes(n)) wrong.push(`row ${n} does not show`);
  for (const [t, d] of f.cards) {
    // (Cut off at the edge of what is in sight, a card has no edge there.)
    const [upper, lower] = [t > at.top + 6, d < at.bottom - 6];
    const inside = [...f.rows].filter(([, y]) => y >= t - 5 && y < d + 5).sort((p, q) => p[1] - q[1]);
    if (upper && t + 40 < at.bottom && !f.heads.some((y) => close(y, t + OF.head))) wrong.push(`the card at ${t} has no heading: they are at ${f.heads}`);
    if (!inside.length) continue;
    const [first, last] = [inside[0], inside.at(-1)];
    // The place of the row that leaves or comes back is the only one that may be empty.
    const fits = (by, want, gap) => by >= want - 1.7 && by <= want + (gap ? at.high : 0) + 1.7;
    if (upper && !fits(first[1] - t, OF.first, next.includes(first[0]))) wrong.push(`the card at ${t} has its first row, ${first[0]}, at ${first[1]}`);
    if (lower && !fits(d - last[1], OF.last(at.high), above.includes(last[0]))) wrong.push(`the card that ends at ${d} has its last row, ${last[0]}, at ${last[1]}`);
  }
  // As many cards as stand there before and after it.
  if (f.cards.length < Math.min(was.cards.length, is.cards.length)) wrong.push(`${f.cards.length} cards`);
  return { wrong, moving };
}

/** The steps of a scene, one after another from the same start: first for a user who asked for no motion (the list as it is drawn at rest), then with it. A step: [what, the keys, the rows that leave or come back in it, whether nothing else moves]. */
async function scene(name, start, steps) {
  const still = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start();
  for (const [, keys] of steps) {
    await keys();
    await rest();
    const at = await place();
    still.push(cutOut(await shot(), Math.round(at.left), Math.round(at.top), Math.round(at.right - at.left), Math.round(at.bottom - at.top)));
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // (A machine that is busy with something else may paint no frame between the first and the last: once more then.)
  for (let round = 0; ; round++) {
    await start();
    const got = [];
    for (const [what, keys, lone, stands] of steps) {
      const at = await place();
      const was = read(await shot(), at);
      rec.cut();
      await keys();
      await rest();
      await rec.now();
      const frames = rec.cut();
      const is = read(await shot(), at);
      const before = new Map();
      const seen = frames.map((f) => wrongIn(read(f, at), at, was, is, lone, before));
      const last = frames.at(-1);
      got.push({ what, stands, corners: corners(is.cards, at), wrong: seen.flatMap((s, i) => s.wrong.map((w) => `frame ${i} of ${frames.length}: ${w}`)).slice(0, 4), moving: seen.filter((s) => s.moving).length, last: cutOut(last, Math.round(at.left), Math.round(at.top), Math.round(at.right - at.left), Math.round(at.bottom - at.top)), left: await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-glides], #tidings-list [aria-hidden="true"] tr, .tidings-card-apart').length + document.getElementById('tidings-list').getAnimations({ subtree: true }).length) });
    }
    if (got.some((g) => !g.stands && !g.moving) && round < 2) continue;
    for (const [i, g] of got.entries()) {
      check(`${name}, ${g.what}: in every frame each row and each card is on its way or at one of its places, with its heading and its rows`, g.wrong, []);
      if (!g.stands) check(`${name}, ${g.what}: there are frames with the rows on their way`, g.moving > 0, true);
      const differs = apart(still[i], g.last, g.corners);
      if (differs || process.env.PICS) {
        save(`${name} ${g.what} still`, still[i]);
        save(`${name} ${g.what} last frame`, g.last);
      }
      check(`${name}, ${g.what}: the last frame is the list as it is drawn without motion, with nothing left behind`, [differs, g.left], ['', 0]);
    }
    return;
  }
}
/** So many steps with a key, everything at rest, then another key. The change before is done with by then, Gmail's notice for it up: z takes it back in one go. */
const go = (key, times, then) => async () => {
  for (let i = 0; i < times; i++) await press(key);
  await page.waitForTimeout(500);
  await press(then);
};
const rec = await record(page);
await scene('wide rows', () => open({ cards: FOUR, css: MARKS(N) }), [
  ['d in the middle of a card', go('j', 1, 'd'), [39]],
  ['z', go('j', 0, 'z'), [39]],
  ['d on the only row of a card', go('j', 3, 'd'), [36]],
  ['z brings the card back', go('j', 0, 'z'), [36]],
  ['d on the last row of a card', go('j', 3, 'd'), [33]],
  ['z at the end of a card', go('j', 0, 'z'), [33]],
  ['d on the first row of a card', go('k', 2, 'd'), [35]],
  ['z at the start of a card', go('j', 0, 'z'), [35]],
]);
await scene(
  'the end of a scrolled list',
  async () => {
    await open({ cards: FOUR, css: MARKS(N) });
    for (let i = 0; i < N; i++) await press('j');
    await rest();
  },
  [
    ['d on the last row', go('j', 0, 'd'), [1]],
    ['z', go('j', 0, 'z'), [1], true],
  ],
);
await scene(
  'narrow rows beside an email',
  async () => {
    await open({ cards: FOUR, css: MARKS(N), split: true });
    for (let i = 0; i < 2; i++) await press('j');
    await press('Enter');
    await stageIs(page, 'read-split');
    await page.waitForTimeout(1500);
  },
  [
    ['d on the email being read', go('j', 0, 'd'), [38]],
    ['z', go('j', 0, 'z'), [38]],
  ],
);

// ---- one card over another ----

/** d on the only row of the second card, and every frame of it. (A busy machine may paint hardly one: then it is done again.) */
async function overIt(css) {
  await open({ cards: FOUR, css });
  for (let i = 0; i < 4; i++) await press('j');
  await rest();
  const calm = await shot();
  let frames = [];
  for (let i = 0; i < 3 && frames.length <= 10; i++) {
    if (i) await press('z');
    await rest();
    rec.cut();
    await press('d');
    await rest();
    await rec.now();
    frames = rec.cut();
  }
  return { calm, frames };
}
// (The patch on the row that leaves is as high as the row here.)
const covered = await overIt(`${MARKS(N)} #tidings-list [aria-hidden="true"] td.yX::after { top: -10px !important; height: 40px !important; }`);
{
  const at = await place();
  // (The patch in a heading is 10px high. On its way it stands between two pixels: 9 of them have its colour then.)
  const whole = (png) => runs(png, at.head, at, near(HEADING)).filter(([, t, d]) => d - t >= 9).length;
  const counts = covered.frames.map(whole);
  check('where a card closes up over one that leaves, its name is in front of the row that leaves, in every frame', [whole(covered.calm), Math.min(...counts), counts.length > 10], [4, 3, true]);
}
const dark = await overIt('div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }');
{
  const at = await place();
  // (Down the edge of the cards, where no row and no letter is.)
  const edge = (png) => runs(png, at.left + 20, at, (r) => r).map(([v]) => v);
  check('and in the dark theme no frame is lighter there than a card', [Math.max(...edge(dark.calm)), Math.max(...dark.frames.flatMap(edge))], [44, 44]);
}

// ---- a long list ----

const MANY = 200;
const LONG = [['First', range(200, 141)], ['Second', range(140, 101)], ['Third', range(100, 1)]];
/** How far down the list the row of a conversation stands: 44px of heading over each card, 8px under it and 16px to the next. */
const down = (n) => (MANY - n) * 40 + 44 + 68 * LONG.findIndex(([, ns]) => ns.includes(n));
await open({ cards: LONG, css: MARKS(MANY) });
const long = () =>
  page.evaluate(() => {
    const s = document.querySelector('#tidings-list .tf');
    const top = s.getBoundingClientRect().top;
    return { long: s.scrollHeight, scroll: s.scrollTop, sight: s.clientHeight, rows: [...s.querySelectorAll('[data-tidings-row]')].map((r) => Math.round((r.getBoundingClientRect().top - top + s.scrollTop) * 10) / 10), cards: [...document.querySelectorAll('.tidings-card')].map((c) => Math.round((c.getBoundingClientRect().top - top + s.scrollTop) * 10) / 10) };
  });
const WHOLE = { long: MANY * 40 + 3 * 68, rows: range(MANY, 1).map(down), cards: LONG.map(([, ns]) => down(ns[0]) - 44) };
const whole = ({ long, rows, cards }) => ({ long, rows, cards });
check('200 rows: the list is as long as they are, and each stands where it is counted to', whole(await long()), WHOLE);
const at = await place();
/**
 * How far the list is scrolled once the cursor went to row `n` from where it was scrolled to: no further where the row is
 * in sight (the first one of a card with its heading), else the row comes to the middle (lib/engine/listScroll.ts).
 */
const goes = (n, was, sight) => {
  if (down(n) < was || down(n) + 40 > was + sight) return Math.max(0, Math.min(WHOLE.long - sight, Math.round(down(n) - (sight - 40) / 2)));
  return Math.min(was, down(n) - (LONG.some(([, ns]) => ns[0] === n) ? 44 : 0));
};
// (Who asked for less motion has the list there at once, and it can be looked at after every step. In a glide: v2-frames.mjs.)
await page.emulateMedia({ reducedMotion: 'reduce' });
rec.cut();
const steps = [];
for (const [key, times] of [['j', MANY - 1], ['k', MANY - 1]]) {
  for (let i = 0; i < times; i++) {
    await press(key);
    steps.push(await page.evaluate(() => {
      const s = document.querySelector('#tidings-list .tf');
      const row = document.querySelector('#tidings-list [data-tidings-row].btb');
      return [Number(row.getAttribute('data-tidings-row').slice(9)) - 1000, s.scrollTop, row.getBoundingClientRect().top - s.getBoundingClientRect().top, s.clientHeight];
    }));
  }
}
await rec.now();
const jumps = [];
steps.forEach(([n, scroll, top, sight], i) => {
  const [up, was] = [i >= MANY - 1, i ? steps[i - 1][1] : 0];
  if (n !== (up ? i - MANY + 3 : MANY - 1 - i)) jumps.push(`step ${i}: on row ${n}`);
  if (!close(top + scroll, down(n), 0.6)) jumps.push(`step ${i}: row ${n} stands at ${top + scroll}`);
  if (top < -0.6 || top + 40 > sight + 0.6) jumps.push(`step ${i}: row ${n} is at ${top}`);
  if (!close(scroll, goes(n, was, sight), 0.6)) jumps.push(`step ${i}: from ${was} to ${scroll}, not ${goes(n, was, sight)}`);
});
check('200 rows, stepped through down and up: the cursor goes row by row, always in sight, and the list moves only for a row that is not', jumps.slice(0, 5), []);
const holes = [];
rec.cut().forEach((png, i) => {
  const f = read(png, at);
  const ys = [...f.rows].sort((p, q) => p[1] - q[1]);
  ys.slice(1).forEach(([n, y], j) => {
    if (ys[j][0] !== n + 1 || !close(y - ys[j][1], down(n) - down(n + 1), 1.1)) holes.push(`frame ${i}: row ${n} at ${y}, under row ${ys[j][0]} at ${ys[j][1]}`);
  });
  if (!ys.length || ys[0][1] > at.top + 40 + 68 + 10 || ys.at(-1)[1] < at.bottom - 40 - 68 - 24) holes.push(`frame ${i}: rows from ${ys[0]} to ${ys.at(-1)}`);
  holes.push(...wrongIn(f, at, f, f, [], new Map()).wrong.map((w) => `frame ${i}: ${w}`));
});
check('200 rows, stepped through: every frame has every row that stands in sight, and the headings', holes.slice(0, 5), []);
await page.emulateMedia({ reducedMotion: null });
// With the wheel, through all of it: what comes into sight has the height it was counted by.
await page.mouse.move((at.left + at.right) / 2, (at.top + at.bottom) / 2);
for (let i = 0; i < 16; i++) {
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(40);
}
await rest();
const end = await long();
check('200 rows, scrolled through with the wheel: the list is as long as before, and every row where it was', [whole(end), end.scroll], [WHOLE, WHOLE.long - end.sight]);
await rec.stop();

report(b.errs);
await b.close();
