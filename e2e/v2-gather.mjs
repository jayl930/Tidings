// A big bundle that stands all over Gmail's inbox cleared in one go, in a real browser with the extension loaded and the
// tab switched to the new structure: 80 of 240 emails, five pages of the inbox. Gmail archives them from the list of a
// search for the bundle's label, in two goes of a page each (lib/engine/act/gather.ts). (A bundle that stands together:
// v2-clear.mjs.)
// - It is off our screen from one frame to the next, and nothing but our rows is in sight while Gmail does it, though
//   Gmail stands on another list for that time.
// - z right after it: Gmail was told nothing yet, and never is. z in the middle: what it was told comes back.
// - An email opened in the middle comes up and stays up, and Gmail is told the rest once it is left.
// How long each took is printed.
// node e2e/v2-gather.mjs <extension dir>
import { clearing } from './lib/clearing.mjs';
import { COLORS, insight } from './lib/insight.mjs';
import { begun, check, clock, forget, header, idOf, launch, listen, mail, panel, report, sight, stages, times, told, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const { press, wait, open, did } = clearing(b, page, COLORS);
const eyes = await insight(page);

const ALL = Array.from({ length: 240 }, (_, i) => 240 - i);
const WORK = ALL.filter((n) => n % 3 === 0);
const NEWS = ALL.filter((n) => n % 3);
const mails = ALL.map((n) => mail(n, { unread: false, labels: [n % 3 ? 'News' : 'Work'] }));

/** Work on screen, all of it, with the keys in the panel; and Gmail at rest on its inbox. */
async function stand() {
  await open('Work', 'panel', { mails, page: 50 });
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, WORK.length, 30_000);
  await begun(page);
  await listen(page);
  await forget(page);
}
/** The clear, from the key to what Gmail says of the last of it. */
const gone = () => until(page, (ids) => ids.every((id) => !window.gmail.box.get(id).inbox), WORK.map(idOf), 30_000);
/** Gmail is back on its inbox, with no list of a search on show, and nothing is ticked. */
const home = async () => {
  await until(page, () => location.hash === '#inbox' && window.gmail.onShow === 'home', null, 15_000);
  await wait(300);
  return page.evaluate(() => [location.hash, window.gmail.onShow, window.gmail.ticks()]);
};
const HOME = ['#inbox', 'home', []];
/** What Gmail was told, in how many goes, and what it was told of altogether. */
const goes = async () => (await did()).map((d) => [d.split(' ')[0], d.split(' ').length - 1]);
const outOfInbox = () => page.evaluate(() => [...window.gmail.box.values()].filter((f) => !f.inbox).map((f) => f.id));
const shown = async () => [(await header(page)).name, (await sight(page)).rows.length];

// ---- the clear ----
await stand();
await eyes.seen();
let from = await clock(page);
await press('e');
await wait(60);
check('the bundle is off the screen at once, and the next one is on it', await shown(), ['News', NEWS.length]);
await gone();
times('80 of 240', from, await told(page));
check('Gmail did it in two goes, a page of the search each', await goes(), [['archive', 50], ['archive', 30]]);
check('and is back where it was, with nothing ticked', await home(), HOME);
check('nothing but our rows was in sight all the time', [await eyes.seen(), await stages(page)], [['our rows'], ['list']]);
check('of the rest nothing is touched', (await outOfInbox()).length, WORK.length);
check('and it is still that bundle on screen', await shown(), ['News', NEWS.length]);

// ---- z when all of it is done ----
from = await clock(page);
await press('z');
await wait(60);
check('z: it is on screen again at once', await shown(), ['Work', WORK.length]);
await until(page, () => [...window.gmail.box.values()].every((f) => f.inbox), null, 60_000);
times('z after it', from, (await told(page)).slice(2));
check('z: Gmail is back where it was', await home(), HOME);
check('z: all of them are there, in their order', (await sight(page)).rows, WORK.map(idOf));
check('z: nothing but our rows was in sight', await eyes.seen(), ['our rows']);

// ---- z right after it ----
await stand();
await press('e');
await wait(100);
await press('z');
await wait(3000);
check('z right after it: Gmail was told nothing at all', [await did(), await outOfInbox()], [[], []]);
check('and stands where it stood, with all of it on our screen', [await home(), await shown()], [HOME, ['Work', WORK.length]]);

// ---- z in the middle ----
await stand();
from = await clock(page);
await press('e');
await until(page, () => window.gmail.did.length === 1, null, 30_000);
await press('z');
await wait(60);
check('z in the middle: all of it is on screen at once', await shown(), ['Work', WORK.length]);
await until(page, () => window.gmail.did.length >= 2 && [...window.gmail.box.values()].every((f) => f.inbox), null, 60_000);
times('z in the middle', from, await told(page));
check('z in the middle: Gmail stands where it stood', await home(), HOME);
await wait(1500);
check('and nothing goes after all', [await outOfInbox(), await shown()], [[], ['Work', WORK.length]]);

// ---- an email opened in the middle ----
for (const [when, ready] of [
  ['while the search is on its way', () => location.hash.startsWith('#search')],
  ['after the first go', () => window.gmail.did.length === 1],
]) {
  await stand();
  await press('e');
  await until(page, ready, null, 30_000);
  from = await clock(page);
  await page.locator(`#tidings-list [data-tidings-row="${idOf(NEWS[0])}"] .bog`).click();
  await until(page, (id) => window.gmail.opened === id && document.documentElement.getAttribute('data-tidings-stage') === 'read', idOf(NEWS[0]), 15_000);
  console.log(`     an email opened ${when}: up after ${Math.round((await clock(page)) - from)} ms`);
  await wait(400);
  await forget(page);
  await eyes.seen();
  await wait(2500);
  check(`an email opened ${when}: it is up and stays up`, [await page.evaluate(() => window.gmail.opened), await stages(page)], [idOf(NEWS[0]), ['read']]);
  check(`an email opened ${when}: and nothing but that is in sight`, await eyes.seen(), ['an email']);
  from = await clock(page);
  await press('Escape');
  await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'list');
  check(`an email opened ${when}: Escape leads to our list`, await shown(), ['News', NEWS.length]);
  await gone();
  times(`the clear with an email opened ${when}, from the Escape on`, from, await told(page));
  check(`an email opened ${when}: Gmail is back where it was`, await home(), HOME);
  check(`an email opened ${when}: all of the bundle is out of the inbox, and nothing else`, (await outOfInbox()).length, WORK.length);
  check(`an email opened ${when}: the panel has no Work any more`, (await panel(page)).rows.some((r) => r.name === 'Work'), false);
}

await eyes.stop();
report(b.errs);
