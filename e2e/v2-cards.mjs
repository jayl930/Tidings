// Our own list in cards, as Home has them (the new structure, lib/engine/cards.ts, on Gmail's page as it was seen
// live: e2e/lib/v2.mjs). The core cuts nothing into cards yet, so the test starts the new structure itself, in the
// page, and hands it the cut (e2e/v2/cards.ts); the extension leaves that tab alone. What it is held against, the
// structure in use, is the extension's own.
// - The look is the one of the structure in use: the same five conversations stand in the same three cards in both,
//   and the two lists are the same picture, pixel for pixel: the boxes, the headings, the rows with the cursor, a tick,
//   both, and the mouse on them. In the light and in the dark theme, with wide rows, and with narrow ones beside an
//   empty pane.
// - A row leaves from the middle of a card, from its end, as the only one of its card, and comes back; at the end of a
//   scrolled list; beside an email. In every frame each row and each card is at its old place, at its new one, or
//   between them, and goes one way only; every card has its heading at its upper edge, its first row 44px under that,
//   and ends 8px under its last row; no row is missing. The last frame is, pixel for pixel, the list as it is drawn for
//   a user who asked for no motion.
// - 200 rows in three cards: the list is as long from the start as it is once every row was seen, a step with the
//   keys never moves it further than it takes, and no frame has a row or a heading missing.
// - The row the user is on stays where it stands when an email comes up beside the list. A click on a heading or
//   between two cards does nothing.
// node e2e/v2-cards.mjs <extension dir> <the old stand-in page> <out dir>
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng, record } from './lib/frames.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, until } from './lib/v2.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[4] ?? '.';
mkdirSync(out, { recursive: true });
const b = await launch(process.argv[2]);
const app = (await build({ entryPoints: [path.join(here, 'v2/cards.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'warning' })).outputFiles[0].text;
const page = await b.ctx.newPage();
const shot = async () => decodePng(await page.screenshot());
/** Gmail's notice of a change is not painted: it comes up over the rows when it likes (e2e/v2-motion.mjs says more). Square corners of the list, for the same reason. */
const PLAIN = 'div.b8 { opacity: 0 !important; } div.b8:not(.bAp) div.vh { display: none; } #tidings-list, div.nH.bkK > div.nH { border-radius: 0 !important; }';

/** Gmail's page in a structure: 'old', the one in use, or 'new', with the inbox cut into `cards`: [name, the numbers of its conversations]. */
async function open(mode, { mails, cards, css = '', emptyPane = true, ...setup }) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode === 'old' ? '0' : 'none');
  let html = await fakeGmail({ mails, quirks: { bySelf: 0 }, ...setup }, PLAIN + css);
  if (mode === 'new') {
    const data = { tidingsKept: { 'sync:prefs': { hideEmptyPane: !emptyPane } }, tidingsCards: cards.map(([name, ns]) => ({ name, ids: ns.map(idOf) })) };
    const end = html.lastIndexOf('</body>');
    html = `${html.slice(0, end)}<script>Object.assign(window, ${JSON.stringify(data)});</script><script>${app}</script>${html.slice(end)}`;
  }
  b.serve(html);
  await page.goto(GMAIL + '#inbox');
  if (mode === 'new') await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n && document.querySelectorAll('.tidings-card').length > 0, mails.length, 40_000);
  else await until(page, (n) => document.querySelectorAll('td[data-gbh-name]').length === n && !document.getElementById('gb-snap'), cards.length, 40_000);
  await page.waitForTimeout(700);
}

// ---- the look, beside the structure in use ----

/** Five conversations, as Gmail's stand-in answers any search: every third one of the inbox. */
const KINDS = { 12: { starred: true }, 9: { unread: true }, 6: { starred: true } };
const BOX = Array.from({ length: 15 }, (_, i) => mail(15 - i, { unread: false, ...KINDS[15 - i] }));
const CARDS = [['Starred mail', [12, 6]], ['New', [9]], ['Other', [15, 3]]];
const IN_CARDS = CARDS.flatMap(([, ns]) => ns);
await b.keep('settings:' + ACCOUNT, { home: [{ id: 'a', name: 'Starred mail', query: 'is:starred' }, { id: 'b', name: 'New', query: 'is:unread' }] });
await b.keep('prefs', { hideEmptyPane: false });
/** Gmail in its dark theme, as far as it says something here: the card its lists stand on, and the text of its rows. */
const DARK = 'div.bkK > div.nH { background: #1f1f1f; } table.F { color: #e3e3e3; }';
/**
 * Two things the stand-in page has on Gmail's rows are left out here, in both structures. A list that leaves the rows
 * out of sight undrawn also cuts off what a row draws outside its own box, and that is how the structure in use draws
 * its cards. (Gmail's own list does so under a class that its searches, and Home is one, do not have.) And the line
 * around the row with Gmail's cursor is the stand-in's own.
 */
const OWN = '.T1fcme tr.zA { content-visibility: visible; } tr.zA.btb { outline: 0; }';

/**
 * The rows of the list, in the order they show: [who, where], the marks of `marks` put on them as Gmail has them; the
 * place of the list; and where the number in each heading begins, px from the edge of the list.
 */
const rowsAs = (mode, marks) =>
  page.evaluate(
    ([mode, marks]) => {
      const list = mode === 'old' ? [...document.querySelectorAll('div[role="main"] .Nu.tf')].find((e) => e.offsetParent) : document.querySelector('#tidings-list .tf');
      const box = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      const rows = [...list.querySelectorAll('tr.zA')].filter((r) => r.offsetParent).sort((p, q) => p.getBoundingClientRect().top - q.getBoundingClientRect().top);
      rows.forEach((r, i) => {
        r.classList.toggle('btb', marks[i]?.includes('cursor') ?? false);
        r.classList.toggle('x7', marks[i]?.includes('tick') ?? false);
      });
      const at = list.getBoundingClientRect();
      const numbers = mode === 'old' ? rows.filter((r) => r.classList.contains('gbh-first')).map((r) => r.getBoundingClientRect().left + parseFloat(r.style.getPropertyValue('--gbh-cl'))) : [...document.querySelectorAll('.tidings-card-count')].map((c) => c.getBoundingClientRect().left);
      return {
        list: box({ left: at.left, top: at.top, width: list.clientWidth, height: list.clientHeight }),
        rows: rows.map((r) => [r.querySelector('.yW [email]').textContent, ...box(r.getBoundingClientRect())]),
        numbers: numbers.map((x) => x - at.left),
      };
    },
    [mode, marks],
  );
/** The part of a picture the cards stand in: from the upper edge of the first to 16px under the last, over the width of the list. */
function cutOut(png, left, top, width, height) {
  const cut = { left, top, width, height, data: Buffer.alloc(width * height * 3) };
  let o = 0;
  for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) for (let c = 0; c < 3; c++) cut.data[o++] = png.data[(y * png.width + x) * png.channels + c];
  return cut;
}
/**
 * What tells two pictures apart: '' when nothing does. (The browser smooths the edges of letters and corners a shade
 * differently from one time to the next.) `but`: parts that are not looked at, each [left, top, right, bottom].
 */
function apart(p, q, but = []) {
  if (p.width !== q.width || p.height !== q.height) return `${p.width}x${p.height}, not ${q.width}x${q.height}`;
  let [many, most, x0, y0, x1, y1] = [0, 0, Infinity, Infinity, -1, -1];
  for (let i = 0; i < p.data.length; i += 3) {
    const d = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
    if (d <= 16) continue;
    const [x, y] = [(i / 3) % p.width, Math.floor(i / 3 / p.width)];
    if (but.some(([l, t, r, d]) => x >= l && x < r && y >= t && y < d)) continue;
    [many, most, x0, y0, x1, y1] = [many + 1, Math.max(most, d), Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  // (Up to four pixels a shade off: a round corner on another one.)
  return many > 4 || most > 40 ? `${many} px differ, by up to ${most}, in ${x1 - x0 + 1}x${y1 - y0 + 1} at ${x0},${y0}` : '';
}
const save = (name, pic) => writeFileSync(path.join(out, name.replace(/[ ,:]+/g, '-') + '.png'), encodePng(pic));

/** The rows' marks looked at, a list of them for the rows from the top, and the row the mouse is on. */
const LOOKS = [
  [['cursor'], null],
  [[null, 'tick', 'cursor tick', 'tick', 'tick'], 0],
  [['tick', 'tick', null, null, 'cursor'], 3],
];
// (High enough for all of the narrow rows.)
await page.setViewportSize({ width: 1280, height: 900 });
for (const [theme, css] of [['light', ''], ['dark', DARK]]) {
  for (const split of [false, true]) {
    const what = `${theme}, ${split ? 'narrow' : 'wide'} rows`;
    const pics = { old: [], new: [] };
    const places = {};
    const numbers = {};
    for (const mode of ['old', 'new']) {
      await open(mode, { mails: mode === 'old' ? BOX : IN_CARDS.map((n) => BOX.find((m) => m.id === idOf(n))), cards: CARDS, split, css: OWN + css });
      if (mode === 'old') {
        // Gmail's select-all box, which the stand-in page has not: 20px wide, 24px in from the edge of the list. The
        // headings begin where its square is drawn, and are placed anew when a row changes.
        await page.evaluate(() => {
          const bar = [...document.querySelectorAll('div[role="main"] .G-atb')].find((e) => e.offsetParent);
          bar.style.position = 'relative';
          bar.insertAdjacentHTML('beforeend', '<div role="checkbox" style="position: absolute; left: 24px; top: 0; width: 20px; height: 20px"></div>');
          bar.closest('div[role="main"]').querySelector('tr.zA').append(document.createElement('td'));
        });
        await until(page, () => [...document.querySelectorAll('[data-gbh-vars]')].every((r) => r.getAttribute('data-gbh-vars').startsWith('3px|')));
      }
      for (const [marks, mouse] of LOOKS) {
        await page.mouse.move(2, 2);
        const at = await rowsAs(mode, marks);
        if (mouse !== null) await page.mouse.move(at.rows[mouse][1] + 300, at.rows[mouse][2] + 20);
        await page.waitForTimeout(300);
        const [left, top] = [at.list[0], at.rows[0][2] - 44];
        const last = at.rows.at(-1);
        places[mode] = [at.list[0], at.list[2], ...at.rows.map(([who, x, y, w, h]) => [who, x, y - top, w, h])];
        numbers[mode] = at.numbers;
        pics[mode].push(cutOut(await shot(), Math.round(left), Math.round(top), Math.round(at.list[2]), Math.round(last[2] + last[4] + 24 - top)));
      }
    }
    check(`${what}: every row stands where it stands in the structure in use`, places.new, places.old);
    // (That one puts the number in a heading 8px after the name rounded to a whole px. Ours is exactly 8px after it: up
    // to half a px off, and its letters are smoothed another way. Everything else is the same picture.)
    check(`${what}: the number in each heading, to half a px`, numbers.new.map((x, i) => Math.abs(x - numbers.old[i]) <= 0.51), CARDS.map(() => true));
    const firsts = CARDS.map((_, i) => places.new[2 + CARDS.slice(0, i).reduce((n, [, ns]) => n + ns.length, 0)][2] - 44);
    const but = numbers.new.map((x, i) => [Math.floor(x) - 1, firsts[i], Math.floor(x) + 11, firsts[i] + 44]);
    LOOKS.forEach((_, i) => {
      const differs = apart(pics.old[i], pics.new[i], but);
      if (differs || process.env.PICS) {
        save(`${what} ${i} old`, pics.old[i]);
        save(`${what} ${i} new`, pics.new[i]);
      }
      check(`${what}, marks ${i}: the same picture as in the structure in use`, differs, '');
    });
  }
}

// ---- in motion ----

await page.setViewportSize({ width: 1280, height: 800 });
const N = 40;
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i);
const MAILS = range(N, 1).map((n) => mail(n, { unread: false }));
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
/* (Where no row has a letter: the text of a row that leaves with its card shows in front of the next one's heading for a moment, all but faded.) */
.tidings-card-head::after { content: ""; position: absolute; left: min(480px, 100% - 100px); top: 17px; width: 20px; height: 10px; background: rgb(${HEADING}); }
${range(n, 1).map(patchCss).join('\n')}`;
const press = (key) => page.keyboard.press(key);
const rest = () => page.waitForTimeout(700);
/** Where a frame is looked at: the part of our list in sight, and the columns the patches, the headings and the cards are looked for in. */
const place = () =>
  page.evaluate(() => {
    const s = document.querySelector('#tidings-list .tf');
    const at = s.getBoundingClientRect();
    const row = s.querySelector('[data-tidings-row]');
    const head = document.querySelector('.tidings-card-head').getBoundingClientRect();
    return { top: at.top, bottom: at.top + s.clientHeight, left: at.left, right: at.left + s.clientWidth, high: row.getBoundingClientRect().height, row: row.querySelector('td.yX').getBoundingClientRect().left + 120, head: head.left + Math.min(480, head.width - 100) + 10, card: at.left + 21 };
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
      got.push({ what, stands, wrong: seen.flatMap((s, i) => s.wrong.map((w) => `frame ${i} of ${frames.length}: ${w}`)).slice(0, 4), moving: seen.filter((s) => s.moving).length, last: cutOut(last, Math.round(at.left), Math.round(at.top), Math.round(at.right - at.left), Math.round(at.bottom - at.top)), left: await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-glides], #tidings-list [aria-hidden="true"] tr, .tidings-card-apart').length + document.getElementById('tidings-list').getAnimations({ subtree: true }).length) });
    }
    if (got.some((g) => !g.stands && !g.moving) && round < 2) continue;
    for (const [i, g] of got.entries()) {
      check(`${name}, ${g.what}: in every frame each row and each card is on its way or at one of its places, with its heading and its rows`, g.wrong, []);
      if (!g.stands) check(`${name}, ${g.what}: there are frames with the rows on their way`, g.moving > 0, true);
      const differs = apart(still[i], g.last);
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
await scene('wide rows', () => open('new', { mails: MAILS, cards: FOUR, css: MARKS(N) }), [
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
    await open('new', { mails: MAILS, cards: FOUR, css: MARKS(N) });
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
    await open('new', { mails: MAILS, cards: FOUR, css: MARKS(N), split: true });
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

// ---- a long list ----

const MANY = 200;
const LONG = [['First', range(200, 141)], ['Second', range(140, 101)], ['Third', range(100, 1)]];
/** How far down the list the row of a conversation stands: 44px of heading over each card, 8px under it and 16px to the next. */
const down = (n) => (MANY - n) * 40 + 44 + 68 * LONG.findIndex(([, ns]) => ns.includes(n));
await open('new', { mails: range(MANY, 1).map((n) => mail(n, { unread: false })), cards: LONG, css: MARKS(MANY) });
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
  const first = LONG.some(([, ns]) => ns[0] === n);
  if (n !== (up ? i - MANY + 3 : MANY - 1 - i)) jumps.push(`step ${i}: on row ${n}`);
  if (!close(top + scroll, down(n), 0.6)) jumps.push(`step ${i}: row ${n} stands at ${top + scroll}`);
  // In sight whole, the first row of a card with its heading; and the list moved no further than that took.
  if (top < (up && first ? 44 : 0) - 0.6 || top + 40 > sight + 0.6) jumps.push(`step ${i}: row ${n} is at ${top}`);
  if (Math.abs(scroll - was) > (first ? 84 : 40) + 68 + 0.6 || (scroll - was) * (up ? -1 : 1) < 0) jumps.push(`step ${i}: from ${was} to ${scroll}`);
});
check('200 rows, stepped through down and up: the cursor goes row by row, always in sight, and the list never jumps', jumps.slice(0, 5), []);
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

// ---- an email beside the list, and clicks ----

await open('new', { mails: MAILS, cards: FOUR, split: true, emptyPane: false });
const stands = () =>
  page.evaluate(() => {
    const s = document.querySelector('#tidings-list .tf');
    const row = s.querySelector('[data-tidings-row].btb');
    return { row: row.getAttribute('data-tidings-row'), at: Math.round(row.getBoundingClientRect().top - s.getBoundingClientRect().top), high: row.getBoundingClientRect().height, cards: [...document.querySelectorAll('.tidings-card')].map((c) => c.getBoundingClientRect().height) };
  });
const tall = (high) => FOUR.map(([, ns]) => ns.length * high + 52);
for (let i = 0; i < 25; i++) await press('j');
for (let i = 0; i < 5; i++) await press('k');
await rest();
const wide = await stands();
check('on one line: the cards are as high as their rows', [wide.row, wide.high, wide.cards], [idOf(20), 40, tall(40)]);
await press('Enter');
await stageIs(page, 'read-split');
await rest();
check('an email comes up beside the list: its row stays where it stands, and the cards are as high as the narrow rows', await stands(), { ...wide, high: 80, cards: tall(80) });
await press('u');
await stageIs(page, 'list');
await rest();
check('and so it does when the email is closed', await stands(), wide);

for (let i = 0; i < 25; i++) await press('k');
await rest();
const quiet = () => page.evaluate(() => [document.documentElement.getAttribute('data-tidings-stage'), window.tidingsApp.core.view.cursor, window.tidingsApp.core.view.open, window.tidingsApp.core.view.picked.length, document.querySelectorAll('#tidings-list tr.aqw').length, String(getSelection()).trim()]);
const calm = await quiet();
const third = await page.evaluate(() => {
  const r = document.querySelectorAll('.tidings-card')[2].getBoundingClientRect();
  return [r.left, r.top, r.width];
});
for (const [x, y] of [[40, 22], [300, 22], [300, -8], [4, 60]]) await page.mouse.dblclick(third[0] + x, third[1] + y);
check('a click on a heading, between two cards or beside the rows does nothing', [calm.slice(0, 5), await quiet()], [['list', idOf(N), null, 0, 0], calm]);

report(b.errs);
await b.close();
