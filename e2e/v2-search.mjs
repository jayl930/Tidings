// The engine behind our list, in a real browser (the new structure): it reads a search of Gmail's while our
// list stands, opens mail that is not in the inbox, and ends a read early for an email the user waits for.
// Nobody on the screen asks for the first two yet, and the extension's own world is out of a test's reach. So
// the page starts the app itself (e2e/v2/search.ts), with the browser as its world as in Gmail's tab: the
// extension is not in this browser at all.
// - The recorder sees Gmail's words in its search box when nothing of ours stands before them: without that,
//   what follows would mean nothing.
// - While Gmail searches, in every frame the browser paints the whole window is as it was: our list, the panel,
//   and Gmail's search box, with nothing in it or with the words the user had left there.
// - The search's rows are the right ones, mail of the inbox told from mail that is not in it, and the tab's
//   history is one step longer at most.
// - A letter typed in the box while Gmail is away for us is there afterwards, and the caret behind it.
// - Mail that is not in the inbox opens in Gmail's reader, beside our list where Gmail is split, and Esc brings
//   the list back; so does the browser's Back.
// - An email opened in the middle of a read of three pages is up as fast as without one.
// node e2e/v2-search.mjs <extension dir> <the old stand-in page> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { encodePng, record } from './lib/frames.mjs';
import { check, fakeGmail, GMAIL, idOf, mail, report, sight, stageIs, until } from './lib/v2.mjs';

const browser = await chromium.launch({ headless: true, channel: 'chromium' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
let body = '';
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body }));

/** Mail that has a star: two conversations of the inbox, and two that are archived. */
const STARS = [22, 14, 9, 3];
const INSIDE = [22, 9];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(n, { unread: n % 3 === 0, starred: STARS.includes(n), inbox: !STARS.includes(n) || INSIDE.includes(n), subject: n === 9 ? 'A lamp for the desk' : 'Subject ' + n }));

// (Gmail's own "Loading…" at the top of its page is no part of this. It shows while Gmail loads anything, the
// further pages of the inbox too, and on this page it stands over the middle of the search box.)
const QUIET = 'div.vY { visibility: hidden; }';
/** Gmail's page with the app in it, our list up. */
async function open(setup = {}) {
  body = await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }, QUIET, 'search.ts');
  await page.goto('about:blank');
  await page.goto(GMAIL + '#inbox');
  const all = (setup.mails ?? MAILS).filter((m) => m.inbox).length;
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, all);
  await stageIs(page, 'list');
  await until(page, () => window.tidings.app.runner.idle());
}
const search = (words) => page.evaluate(async (list) => {
  const { ev, ms } = await window.tidings.ask(list);
  return { ids: ev.rows.map((r) => r.id), inside: ev.rows.filter((r) => r.inbox).map((r) => r.id), complete: ev.complete, ms: Math.round(ms) };
}, 'search:' + words);
const address = () => page.evaluate(() => location.hash.replace(/^#/, ''));
const isBack = () => until(page, () => window.gmail.onShow === 'home' && location.hash === '#inbox');
const box = () => page.evaluate(() => {
  const i = document.querySelector('input[name="q"]');
  return { text: i.value, at: i.selectionStart, inIt: document.activeElement === i };
});
const press = (key) => page.keyboard.press(key);
/** One of the scenes below: one that comes to nothing does not keep the others from being looked at. */
async function scene(what, run) {
  try {
    await run();
  } catch (e) {
    check(what, String(e).slice(0, 400), 'it came to its end');
  }
}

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
/** The app is told to show it. (The core takes no row for it that is in none of its lists: what asks for one comes later.) */
const read = (id) => page.evaluate((want) => {
  const { app } = window.tidings;
  const { core } = app;
  window.gmail.wanted = want;
  const rows = core.rows.bind(core);
  core.rows = (...of) => (rows(...of).includes(want) ? rows(...of) : [...rows(...of), want]);
  core.open(want);
}, id);
for (const split of [true, false]) {
  await scene(`mail that is not in the inbox, ${split ? 'Gmail split' : 'Gmail as it is'}`, async () => {
    await open({ split });
    await search('is:starred');
    await isBack();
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

// ---- an email in the middle of a read ----
const LONG = Array.from({ length: 130 }, (_, i) => mail(130 - i, { unread: false }));
/** The email is asked for: how long it takes to be up, ms. `ago`: a read of the inbox began this long before. */
async function took(id, ago) {
  if (ago !== null) await page.evaluate(() => window.tidings.app.runner.refresh());
  if (ago) await page.waitForTimeout(ago);
  const at = await address();
  const ms = await page.evaluate(
    (want) =>
      new Promise((done) => {
        const { app } = window.tidings;
        const since = performance.now();
        app.core.open(want);
        app.engine.hurry();
        const look = () => (app.engine.showing() === want ? done(performance.now() - since) : requestAnimationFrame(look));
        look();
      }),
    id,
  );
  await press('Escape');
  await isBack();
  await until(page, () => window.tidings.app.runner.idle());
  return { ms, at };
}
// (Gmail has an email it showed before at hand: what is measured is the way there, not Gmail's loading.)
await scene('an email in the middle of a read', async () => {
  await open({ mails: LONG, page: 50 });
  const ID = idOf(125);
  await took(ID, null);
  const from = new Set();
  const times = { list: [], read: [] };
  for (let i = 0; i < 10; i++) {
    times.list.push((await took(ID, null)).ms);
    const r = await took(ID, 100 + i * 170);
    times.read.push(r.ms);
    from.add(r.at);
  }
  const mean = (list) => Math.round(list.reduce((sum, v) => sum + v, 0) / list.length);
  console.log(`an email is up after ${mean(times.list)} ms from the list, and after ${mean(times.read)} ms in the middle of a read (asked for at ${[...from].join(', ')}): ${times.read.map(Math.round).join(' ')}`);
  check('an email opened in the middle of a read of three pages is up as fast as from the list', mean(times.read) - mean(times.list) < 250, true);
  check('some were asked for with Gmail on a further page', [...from].some((at) => /^inbox\/p/.test(at)), true);
});

report(errs);
await browser.close();
