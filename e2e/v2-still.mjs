// Rows that come into our list while the inbox is read page by page never move what the user looks at
// (lib/screen/still.ts), in every frame, in a real browser: only it lays the list out, and holds a list in place by a
// rule of its own. Seen on real Gmail in live round 18: after F5 on an email and Escape our list ran on by a page's length
// each time a page was read, until the row under the cursor was out of sight.
// - The whole inbox after F5 on an email and Escape: the row under the cursor stays where it is; scrolled away from it
//   with the wheel, the rows in sight do.
// - A bundle, with the cursor on older mail that Home's search has found already: the mail of the further pages goes in
//   above it. On Home the same, with the cursor in the lower card.
// - The topmost row in sight goes elsewhere for a new reply: the list does not run after it.
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 280;
/** The `i`th mail from the top is the number N - i. Home's search finds older mail as well: starred ones of every page. (On the first page the last mail of Home stands above the one that is read here.) */
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, important: i % 2 === 0 && i <= 62, starred: [5, 50, 130, 210, 230, 250].includes(i), labels: i % 3 === 0 || i > 200 ? ['Work'] : [] }));
const at = (i) => idOf(N - i);
const short = (id) => Number(id.split(':')[1]).toString(16).padStart(16, '0');
const setup = { mails: MAILS, split: true, page: 100, quirks: { bySelf: 0 } };

const open = async (hash) => {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail(setup));
  await page.goto(GMAIL + hash);
};
/** From here on, in every frame: how many rows our list has, and where the row `id` stands in the part in sight. */
const film = (id) =>
  page.evaluate((id) => {
    window.__film = [];
    const me = (window.__me = {});
    const look = () => {
      if (window.__me !== me) return;
      const scroller = document.querySelector('#tidings-list .tf');
      const row = scroller.querySelector(`[data-tidings-row="${id}"]`);
      const now = [scroller.querySelectorAll('[data-tidings-row]').length, row && Math.round(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top)];
      if (JSON.stringify(now) !== JSON.stringify(window.__film.at(-1))) window.__film.push(now);
      requestAnimationFrame(look);
    };
    look();
  }, id);
const cursor = () => page.evaluate(() => document.querySelector('#tidings-list tr.btb')?.getAttribute('data-tidings-row') ?? null);
/** The topmost row that can be seen whole. */
const topmost = () =>
  page.evaluate(() => {
    const top = document.querySelector('#tidings-list .tf').getBoundingClientRect().top;
    return [...document.querySelectorAll('#tidings-list [data-tidings-row]')].find((r) => r.getBoundingClientRect().top >= top).getAttribute('data-tidings-row');
  });
const readIn = () => until(page, (n) => window.__film.at(-1)[0] >= n, N);
/** The rows came in at least twice, and the one that was looked at stood in one place. */
const still = async () => {
  // (The order of it all is settled a second after the last page is in.)
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => window.__film);
  if (process.env.FILM) console.log(JSON.stringify(seen));
  return [new Set(seen.map(([n]) => n)).size >= 3, new Set(seen.map(([, y]) => y)).size];
};
const wheel = async (by) => {
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, by);
  await page.waitForTimeout(150);
};

await open('#inbox');
await toInbox(page);
await page.waitForTimeout(500);

// ---- the whole inbox, after F5 on an email of the first page and Escape ----
for (const away of [false, true]) {
  await open('#inbox/' + short(at(75)));
  await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'read-split', null, 30_000);
  await page.keyboard.press('Escape');
  await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'list');
  await page.waitForTimeout(400);
  if (away) await wheel(-1500);
  await film(away ? await topmost() : at(75));
  await readIn();
  check(`the whole inbox${away ? ', scrolled away from the cursor: the topmost row in sight' : ': the row under the cursor'} stays where it is as the pages come in`, await still(), [true, 1]);
  check('and the cursor is on the email that was read', await cursor(), at(75));
}

// ---- a bundle: the cursor on its last row, which is older mail Home has found ----
await open('#inbox');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 0 && !document.querySelector('[data-grey]'), null, 30_000);
await clickBundle(page, 'label:Work');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 30);
for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowDown');
await page.waitForTimeout(350);
const last = await cursor();
await film(last);
check('a bundle: the cursor is on older mail, with more to come above it', [at(210), at(230), at(250)].includes(last), true);
await until(page, () => window.__film.at(-1)[0] >= 130);
check('a bundle: the row under the cursor stays where it is', await still(), [true, 1]);

// ---- Home: the cursor is in the lower card, and more of the mail of the further pages belongs in the upper one by now ----
await open('#inbox');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 30 && !document.querySelector('[data-grey]'), null, 30_000);
for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowDown');
await wheel(100);
await film(await cursor());
await page.evaluate((ids) => ids.forEach((id) => window.gmail.elsewhere(id, { type: 'star', on: true })), [at(120), at(125), at(220), at(225)]);
// (The core keeps back what would push the rows on Home down.)
await until(page, (n) => document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Work"] .c').textContent === n, String(MAILS.filter((m) => m.labels.includes('Work')).length));
await page.waitForTimeout(1500);
check('Home: the row under the cursor stays where it is', await page.evaluate(() => new Set(window.__film.map(([, y]) => y)).size), 1);

// ---- the topmost row in sight has a new reply: it goes to the top of the list, and the list stays ----
await toInbox(page);
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
const [top, next] = await page.evaluate(() => {
  document.querySelector('#tidings-list .tf').scrollTop = 40 * 40;
  return [...document.querySelectorAll('#tidings-list [data-tidings-row]')].slice(40, 42).map((r) => r.getAttribute('data-tidings-row'));
});
await page.waitForTimeout(150);
await film(next);
await page.evaluate((id) => (window.gmail.bump(id), window.gmail.catchUp()), top);
await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]').getAttribute('data-tidings-row') === id, top);
await page.waitForTimeout(500);
check('a new reply to the topmost mail in sight: the row below it stays where it is', await page.evaluate(() => new Set(window.__film.map(([, y]) => y)).size), 1);

report(b.errs);
await b.close();
