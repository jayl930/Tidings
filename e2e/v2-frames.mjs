// What is painted of our own list, frame by frame (the new structure, on Gmail's page as it was seen live:
// e2e/lib/v2.mjs). The rows of our list that are out of sight are left undrawn. A browser draws such a row
// one frame after it came into sight: in time while the user scrolls, and too late when the row stands in
// sight in one go, with the rows above it gone to another bundle or the list scrolled a long way. Then our
// list was painted empty for a frame (tried in Chromium, 2026-12-24). Nothing the page says of itself tells
// such a frame from the next one, so the frames themselves are read here (e2e/lib/frames.mjs).
// - The recorder sees a state that lasts one frame: without that, nothing below would mean anything.
// - In no frame our list shows fewer rows than before a step or after it: on to a bundle whose rows stood far
//   down the inbox, and back; many steps of the cursor down the list; an email opened beside the list, where
//   the rows turn narrow, and closed again.
// - The row the cursor is on keeps its mark in every frame of an opening.
// node e2e/v2-frames.mjs <extension dir> <the old stand-in page> <out dir>
import { filmed } from './lib/failing.mjs';
import { decodePng, linesIn, record } from './lib/frames.mjs';
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const ext = process.argv[2];
const b = await launch(ext);
const N = 120;
// The 30 oldest conversations are under a label: its bundle is the last 30 rows of the inbox, far out of sight
// from the top and further down than a browser draws ahead.
const MAILS = Array.from({ length: N }, (_, i) => {
  const n = N - i;
  return mail(n, { unread: n % 7 === 0, labels: n <= 30 ? ['Old'] : n % 2 ? ['Work'] : [] });
});
const page = await b.ctx.newPage();
/** A tab on Gmail's page, switched to the new structure. */
async function open(setup = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await stageIs(page, 'list');
}
const press = (key) => page.keyboard.press(key);
const rowsAre = (n) => until(page, (want) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === want, n);
const emailIs = (id) => until(page, (want) => window.gmail.opened === want && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === want, id);
const atRest = () => page.waitForTimeout(400);
/** The part of the page where the senders of our rows stand, for as far down as our list is in sight. */
const senders = () =>
  page.evaluate(() => {
    const host = document.getElementById('tidings-list');
    const scroller = host.querySelector('.tf');
    const cell = host.querySelector('[data-tidings-row] td.yX').getBoundingClientRect();
    const top = scroller.getBoundingClientRect().top;
    return { left: cell.left, right: cell.right, top, bottom: top + scroller.clientHeight, wide: window.innerWidth };
  });
/** How many lines of text stand there in a picture of the page. */
const lines = (png, box) => linesIn(png, box, box.wide);
/** How many of our rows have their first line of text wholly in sight. */
const rowsIn = () =>
  page.evaluate(() => {
    const scroller = document.querySelector('#tidings-list .tf');
    const { top } = scroller.getBoundingClientRect();
    return [...scroller.querySelectorAll('[data-tidings-row] td.yX')].filter((c) => c.getBoundingClientRect().top >= top && c.getBoundingClientRect().bottom <= top + scroller.clientHeight).length;
  });

const rec = await record(page);
/**
 * A step is taken, and every frame painted on the way is read: none shows fewer rows of ours than the page
 * did at rest before the step, or does at rest after it (one line less at most: a row cut at an edge). Our
 * list may stand elsewhere after the step than before it (the panel folds beside an email): a frame is read
 * at both places, and the place with more in it counts. `shorter`: the rows are on one line after the step and
 * were on three before it. They glide together from where they stood: at first as many lines are in sight as
 * there were rows with their first line in sight.
 */
async function painted(what, step, shorter = false) {
  await atRest();
  const was = await senders();
  const before = shorter ? await rowsIn() : lines(decodePng(await page.screenshot()), was);
  rec.cut();
  await step();
  await atRest();
  const frames = rec.cut();
  const box = await senders();
  const after = lines(decodePng(await page.screenshot()), box);
  const seen = frames.map((f) => Math.max(lines(f, was), lines(f, box)));
  const need = Math.min(before, after) - 1;
  const ok = seen.length > 0 && need > 3 && seen.every((n) => n >= need);
  const few = seen.flatMap((n, i) => (n < need ? [i] : []));
  const said = ok ? ['every frame has its rows'] : [`${before} lines of text before, ${after} after, and in the frames between: ${seen.join(' ') || 'no frame'}`];
  check(what, filmed(said, few.slice(0, 3).map((i) => [`frame ${i}`, frames[i].file])), ['every frame has its rows']);
}

// ---- the recorder ----
await open();
/** Our list is hidden for exactly one frame. The fewest lines of text a frame showed. */
async function oneFrame() {
  await atRest();
  rec.cut();
  await page.evaluate(() => {
    const el = document.getElementById('tidings-list');
    el.style.visibility = 'hidden';
    requestAnimationFrame(() => requestAnimationFrame(() => (el.style.visibility = '')));
  });
  await atRest();
  const box = await senders();
  return Math.min(...rec.cut().map((f) => lines(f, box)));
}
let empty = false;
for (let i = 0; i < 3 && !empty; i++) empty = (await oneFrame()) === 0;
check('the recorder sees a state that lasts one frame: our list, hidden for one', empty, true);

// ---- the list alone ----
const drawn = () =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll('#tidings-list [data-tidings-row]')];
    const how = (row) => getComputedStyle(row).contentVisibility;
    return [how(rows[0]), how(rows[rows.length - 1])];
  });
check('the rows in sight are drawn by our word, the ones far out of sight are left to the browser, undrawn', await drawn(), ['visible', 'auto']);
await painted('on to a bundle whose rows stood far down the inbox: no frame without them', async () => {
  await clickBundle(page, 'label:Old');
  await rowsAre(30);
});
await painted('back to the whole inbox: no frame without its rows', async () => {
  await toInbox(page);
  await rowsAre(N);
});
await painted('forty steps down the list: no frame with a row missing', async () => {
  for (let i = 0; i < 40; i++) await press('j');
  await until(page, (id) => document.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') === id, idOf(N - 40));
});
await painted('from far down the inbox on to the bundle and back, one right after the other: no frame without rows', async () => {
  await clickBundle(page, 'label:Old');
  await rowsAre(30);
  await toInbox(page);
  await rowsAre(N);
});

// ---- an email beside the list ----
await open({ split: true });
for (let i = 0; i < 40; i++) await press('j');
await painted('an email opened beside the list, the rows turning narrow: no frame without them', async () => {
  await press('Enter');
  await emailIs(idOf(N - 40));
  await stageIs(page, 'read-split');
});
await painted('on to the next emails: no frame with a row missing', async () => {
  for (let i = 1; i <= 6; i++) {
    await press('j');
    await emailIs(idOf(N - 40 - i));
  }
});
await painted('closed again, the rows back on one line: no frame without them', async () => {
  await press('Escape');
  await stageIs(page, 'list');
}, true);

// ---- the mark of the cursor ----
/** The colour of the row the cursor is on (lib/engine/look.ts) shows in this frame, in more than some edge of a letter. */
const marked = (png) => {
  let n = 0;
  for (let y = 0; y < png.height; y += 4) for (let x = 0; x < png.width; x += 8) {
    const i = (y * png.width + x) * png.channels;
    if (png.data[i] === 238 && png.data[i + 1] === 242 && png.data[i + 2] === 247) n++;
  }
  return n > 40;
};
// (It went out as the rows came to rest beside the email, and came back over 100 ms: at every opening, until 2026-12-27.)
await atRest();
rec.cut();
await press('Enter');
await stageIs(page, 'read-split');
await atRest();
await atRest();
const marks = rec.cut();
const out = marks.flatMap((f, i) => (marked(f) ? [] : [i]));
check('an email opened beside the list: in every frame the row the cursor is on has its mark', filmed(marks.length ? out.map((i) => `not in frame ${i} of ${marks.length}`) : ['no frame'], out.slice(0, 3).map((i) => [`frame ${i}`, marks[i].file])), []);

await rec.stop();
report(b.errs);
await b.close();
