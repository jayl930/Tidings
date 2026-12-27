// The engine behind our list, in a real browser (the new structure): it reads a search of Gmail's while our
// list stands, and opens mail that is not in the inbox. The searches are asked for by the test, one by one: so the page
// starts the app itself, and the extension is not in this browser at all (e2e/lib/by-page.mjs).
// - The recorder sees Gmail's words in its search box when nothing of ours stands before them: without that,
//   what follows would mean nothing.
// - While Gmail searches, in every frame the browser paints the whole window is as it was: our list, the panel,
//   and Gmail's search box, with nothing in it or with the words the user had left there.
// - The search's rows are the right ones, mail of the inbox told from mail that is not in it, and the tab's
//   history is one step longer at most.
// - A letter typed in the box while Gmail is away for us is there afterwards, and the caret behind it.
// - Mail that is not in the inbox opens in Gmail's reader, beside our list where Gmail is split, and Esc brings
//   the list back; so does the browser's Back. The user opens it from Home, where mail with a star stands wherever it is.
// node e2e/v2-search.mjs <extension dir> <the old stand-in page> <out dir>
import fs from 'node:fs';
import path from 'node:path';
import { byPage, scene } from './lib/by-page.mjs';
import { encodePng, record } from './lib/frames.mjs';
import { check, clickBundle, idOf, mail, report, sight, stageIs, until } from './lib/v2.mjs';

/** Mail that has a star: two conversations of the inbox, and two that are archived. */
const STARS = [22, 14, 9, 3];
const INSIDE = [22, 9];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(n, { unread: n % 3 === 0, starred: STARS.includes(n), inbox: !STARS.includes(n) || INSIDE.includes(n), subject: n === 9 ? 'A lamp for the desk' : 'Subject ' + n }));
const { page, errs, close, open, address, isBack, press } = await byPage(MAILS);
const search = (words) => page.evaluate(async (list) => {
  const { ev, ms } = await window.tidings.ask(list);
  return { ids: ev.rows.map((r) => r.id), inside: ev.rows.filter((r) => r.inbox).map((r) => r.id), complete: ev.complete, ms: Math.round(ms) };
}, 'search:' + words);
const box = () => page.evaluate(() => {
  const i = document.querySelector('input[name="q"]');
  return { text: i.value, at: i.selectionStart, inIt: document.activeElement === i };
});

// ---- every frame ----
const rec = await record(page);
// (The browser hands on a frame only when something was painted anew. So a few pixels in a corner change ten times a second: that shows that it goes on handing them on.)
const ticking = () => page.addStyleTag({ content: '@keyframes fake-tick { from { background: #000 } to { background: #fff } } html::before { content: ""; position: fixed; left: 0; bottom: 0; width: 8px; height: 8px; z-index: 2147483647; animation: fake-tick 1s steps(10) infinite; }' });
/** The browser smooths the edges of what it paints anew a little otherwise each time: a colour that is off by no more than this (of 255) is the same. */
const NOISE = 24;
/**
 * Where two frames differ: which part of the window, in which lines of pixels, and by how much at most. The
 * bottom 8px, where the marks of the test are, do not count, nor does what stands in `but` (the page's px).
 */
function differ(a, b, but) {
  const parts = {};
  const wide = a.width * a.channels;
  for (let y = 0; y < a.height - 8; y++) {
    if (!a.data.compare(b.data, y * wide, (y + 1) * wide, y * wide, (y + 1) * wide)) continue;
    let most = 0;
    for (let x = 0; x < a.width; x++) {
      if (but && x >= but.left && x < but.right && y >= but.top && y < but.bottom) continue;
      for (let i = y * wide + x * a.channels, k = 0; k < 3; k++) most = Math.max(most, Math.abs(a.data[i + k] - b.data[i + k]));
    }
    if (most <= NOISE) continue;
    const part = (parts[y < 64 ? "Gmail's search box" : 'below it'] ??= { lines: [], most: 0 });
    part.lines.push(y);
    part.most = Math.max(part.most, most);
  }
  return parts;
}
const out = process.argv[4];
if (out) fs.mkdirSync(out, { recursive: true });
let pictures = 0;
/** The two frames as pictures in the out dir, to be looked at. */
function keep(...frames) {
  if (!out) return;
  pictures++;
  for (const [i, { width, height, channels, data }] of frames.entries()) {
    const rgb = Buffer.alloc(width * height * 3);
    for (let p = 0; p < width * height; p++) data.copy(rgb, p * 3, p * channels, p * channels + 3);
    fs.writeFileSync(path.join(out, `v2-search-${pictures}${i ? '-then' : '-before'}.png`), encodePng({ width, height, data: rgb }));
  }
}
/** What a frame painted during `step` showed otherwise than before it (leave out `but`), and how many frames there were. */
async function painted(step, but = null) {
  await page.waitForTimeout(400);
  rec.cut();
  await rec.now();
  const was = rec.cut().at(-1);
  const got = await step();
  await page.waitForTimeout(1500);
  await rec.now();
  const frames = rec.cut();
  const odd = frames.map((f) => [differ(was, f, but), f]).filter(([parts]) => Object.keys(parts).length);
  if (odd.length) keep(was, odd[0][1]);
  return { got, frames: frames.length, odd: [...new Set(odd.flatMap(([parts]) => Object.keys(parts)))], n: odd.length, first: odd[0]?.[0] };
}
const still = (what, p) => {
  console.log(`${what}: ${p.frames} frames, ${p.n} of them different${p.n ? ' (the first: ' + JSON.stringify(p.first) + ')' : ''}; the search took ${p.got.ms} ms`);
  check(what, [p.frames > 10, p.odd], [true, []]);
};
await scene("the recorder, with Gmail's words in sight", async () => {
  await open();
  await ticking();
  await search('is:starred');
  await isBack();
  await page.evaluate(() => (document.getElementById('tidings-search').disabled = true));
  const bare = await painted(() => search('is:starred'));
  check("the recorder sees Gmail's words where nothing of ours stands before them", bare.odd, ["Gmail's search box"]);
  await page.evaluate(() => (document.getElementById('tidings-search').disabled = false));
});
await scene('every frame of a search', async () => {
  const steps = await page.evaluate(() => history.length);
  const p = await painted(() => search('is:starred'));
  still('nothing on the page moves while Gmail searches', p);
  check('the search has its rows, those of the inbox told from the others', [p.got.ids, p.got.inside, p.got.complete], [STARS.map(idOf), INSIDE.map(idOf), true]);
  check("Gmail is back on its inbox, and the tab's history is as long as before", [await address(), await page.evaluate(() => history.length)], ['inbox', steps]);
});
await scene('every frame with words of the user in the box', async () => {
  await page.click('input[name="q"]');
  await page.keyboard.type('from someone');
  await page.evaluate(() => document.activeElement.blur());
  // (Not the button that empties the box: Gmail takes it away when it is back on its inbox, where it wrote nothing into
  // the box itself. It is there again with the next letter typed.)
  const clear = await page.evaluate(() => {
    const { left, right, top, bottom } = document.querySelector('header form > button:nth-last-of-type(2)').getBoundingClientRect();
    return { left, right, top, bottom };
  });
  const p = await painted(() => search('lamp'), clear);
  still('nor does what the user had left in the search box', p);
  check('it is in it afterwards', (await box()).text, 'from someone');
  check('a word is found', p.got.ids, [idOf(9)]);
});

// ---- typed while Gmail is away for us ----
for (const wait of [150, 700]) {
  await scene(`a letter typed ${wait} ms into a search`, async () => {
    await page.evaluate(() => {
      const i = document.querySelector('input[name="q"]');
      i.blur();
      i.value = '';
    });
    const asked = search('is:starred');
    await until(page, () => location.hash.startsWith('#search/'));
    await page.waitForTimeout(wait);
    await page.click('input[name="q"]');
    await page.keyboard.type('ab');
    await press('ArrowLeft');
    const got = await asked;
    await isBack();
    await page.waitForTimeout(1500);
    check(`what is typed in the search box ${wait} ms into a search is there afterwards, and the caret where it was`, await box(), { text: 'ab', at: 1, inIt: true });
    check('the search is over with the first of it', [got.ids, got.complete], [[], false]);
  });
}
await rec.stop();

// ---- mail that is not in the inbox ----
const shown = (id) => until(page, (want) => window.tidings.app.engine.showing() === want, id);
/** The user opens this one from Home: its entry in the panel, down to its row, Enter. */
async function read(id) {
  await clickBundle(page, 'home');
  await until(page, (want) => !!document.querySelector(`#tidings-list [data-tidings-row="${want}"]`), id);
  for (let i = 0; i < 40 && (await sight(page)).cursor[0] !== id; i++) await press('j');
  await press('Enter');
}
for (const split of [true, false]) {
  await scene(`mail that is not in the inbox, ${split ? 'Gmail split' : 'Gmail as it is'}`, async () => {
    await open({ split });
    await search('is:starred');
    await isBack();
    await clickBundle(page, 'home'); // (Gone to, that is a step of its own: what is asked here is what the email adds.)
    const before = await page.evaluate(() => history.length);
    await read(idOf(14));
    await shown(idOf(14));
    await stageIs(page, split ? 'read-split' : 'read');
    const s = await sight(page);
    check(`${split ? 'beside our list' : 'in place of our list'}: the reader has mail that is not in the inbox`, [s.email, s.list > 0, s.column > 0], [idOf(14), split, true]);
    await press('Escape');
    await stageIs(page, 'list');
    await isBack();
    check('Esc brings the list back, and the history is one step longer at most', [(await sight(page)).email, (await page.evaluate(() => history.length)) - before <= 1], [null, true]);
    await read(idOf(3));
    await shown(idOf(3));
    await page.goBack();
    await stageIs(page, 'list');
    await isBack();
    check("so does the browser's Back", (await sight(page)).address, 'inbox');
  });
}

report(errs);
await close();
