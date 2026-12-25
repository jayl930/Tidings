// An inbox that Gmail splits into category tabs, in the new structure (lib/app): Gmail's own list has the mail of Primary,
// ours has all of it (lib/engine/parted.ts, sweep.ts, glance.ts). In a real browser with the extension loaded and the tab
// switched to it: real keys, the tab's own address and history, every frame's list. Gmail's page is the stand-in of the
// unit tests in a real tab (e2e/lib/v2.mjs, lib/fakepage/parts.ts).
// - The tab starts: the rows of the other tabs join those of Primary, each in its place, and none of Gmail's own lists is
//   in sight at any moment. Gmail is back on its inbox, and the browser's Back does not lead to the search.
// - New mail in another tab is in our list once the browser's tab is looked at again. No row on screen moves in the frames
//   before it is there, and nothing of the search shows.
// - e on a mail of another tab, and z: it goes and is back, here and in Gmail.
// - A bundle with mail in three tabs is cleared with e from the panel's bundle: all of it goes, and nothing else.
// - A mail of another tab opens with Enter, under the inbox's address, and closes with Esc.
// - Where Primary is empty, our list has the mail of the others, and Gmail's own empty list never shows.
// node e2e/v2-tabs.mjs <extension dir> <the old stand-in page> <out dir>
import { begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, stages, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const NAMES = { 11: 'Social', 8: 'Social', 5: 'Social', 10: 'Promotions', 4: 'Promotions' };
const CATEGORIES = Object.fromEntries(Object.entries(NAMES).map(([n, name]) => [idOf(Number(n)), name]));
const ALL = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const MAILS = ALL.map((n) => mail(n, n % 4 ? {} : { labels: ['Work'] }));

/** The numbers of the rows of our list, top to bottom, and of the inbox as Gmail's mailbox has it. */
const ours = () => page.evaluate(() => window.rows());
const theirs = () => page.evaluate(() => window.gmail.query('inbox').map((f) => Number(f.id.split(':')[1]) - 1000));
/** Our list has these rows. */
const has = (want, ms) => until(page, (w) => JSON.stringify(window.rows()) === JSON.stringify(w), want, ms);
const inGmail = (n, inbox) => until(page, ([id, is]) => window.gmail.box.get(id).inbox === is, [idOf(n), inbox]);
const address = () => page.evaluate(() => location.hash.slice(1));

async function open(setup = {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, divided: 'tabs', categories: CATEGORIES, quirks: { bySelf: 0 }, ...setup }));
  await page.goto(GMAIL + '#inbox');
  await page.evaluate(() => {
    window.rows = () => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => Number(r.getAttribute('data-tidings-row').split(':')[1]) - 1000);
    // Every list there was, frame by frame, with where its rows stood, and how the page stood: each once.
    window.__film = [];
    const look = () => {
      const now = JSON.stringify({
        rows: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [Number(r.getAttribute('data-tidings-row').split(':')[1]) - 1000, Math.round(r.getBoundingClientRect().top)]),
        stage: document.documentElement.getAttribute('data-tidings-stage'),
      });
      if (window.__film.at(-1) !== now) window.__film.push(now);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
const film = async () => (await page.evaluate(() => window.__film.splice(0))).map((s) => JSON.parse(s));

// ---- the start ----
await open();
await toInbox(page);
await has(ALL, 30_000);
await begun(page);
check('all mail of the inbox stands in our list, newest first', [await ours(), await theirs()], [ALL, ALL]);
const start = (await film()).filter((s) => s.rows.length);
const order = (rows) => rows.every(([n], i) => !i || rows[i - 1][0] > n);
check('in every frame the rows that were there stood in their order', start.filter((s) => !order(s.rows)).length, 0);
check("Gmail's own list was never in sight", (await stages(page)).includes('native'), false);
check('Gmail is back on its inbox', await address(), 'inbox');

// ---- new mail in another tab ----
await page.evaluate(() => {
  const f = { ...window.gmail.box.get('thread-f:1012'), id: 'thread-f:1013', subject: 'Subject 13', labels: [] };
  window.gmail.category.set(f.id, 'Updates');
  window.gmail.arrive(f);
});
await page.waitForTimeout(1500);
check('new mail in another tab: nobody has told us yet', await ours(), ALL);
await film();
await page.evaluate(() => window.dispatchEvent(new Event('focus')));
await has([13, ...ALL], 20_000);
const before = (await film()).filter((s) => !s.rows.some(([n]) => n === 13));
check('up to the moment it is there our list stands still, and nothing of the search shows', [new Set(before.map((s) => JSON.stringify(s))).size <= 1, before.every((s) => s.stage === 'list')], [true, true]);
await until(page, () => location.hash === '#inbox');

// ---- e and z on a mail of another tab ----
await page.waitForTimeout(1500);
const row = (n) => page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"]`);
await page.evaluate(() => document.activeElement?.blur());
for (let i = 0; i < 20 && !(await row(8).evaluate((el) => el.classList.contains('btb') || el.hasAttribute('data-tidings-cursor'))); i++) await page.keyboard.press('j');
await page.keyboard.press('e');
await has([13, 12, 11, 10, 9, 7, 6, 5, 4, 3, 2, 1], 3_000);
await inGmail(8, false);
await page.keyboard.press('z');
await has([13, ...ALL], 3_000);
await inGmail(8, true);
await page.waitForTimeout(3000);
check('e and z on a mail of another tab: it is back, here and in Gmail', [await ours(), await theirs()], [[13, ...ALL], [13, ...ALL]]);

// ---- an email of another tab ----
await page.keyboard.press('Enter');
await until(page, () => window.gmail.opened !== null);
await stageIs(page, 'read');
check("a mail of another tab opens under the inbox's address", [await page.evaluate(() => window.gmail.opened), (await address()).startsWith('inbox/')], [idOf(8), true]);
await page.keyboard.press('Escape');
await stageIs(page, 'list');
await until(page, () => location.hash === '#inbox');
check('closed, our list is as it was', await ours(), [13, ...ALL]);

// ---- a bundle across tabs ----
await clickBundle(page, 'label:Work');
await has([12, 8, 4], 5_000);
await page.locator('#tidings-list > .tidings-head').locator('[aria-label="Archive all"]').click();
for (const n of [12, 8, 4]) await inGmail(n, false);
const left = [13, 11, 10, 9, 7, 6, 5, 3, 2, 1];
await page.waitForTimeout(3000);
check('a bundle with mail in several tabs is cleared, and nothing else', await theirs(), left);

// ---- an empty Primary ----
await open({ mails: MAILS.filter((m) => CATEGORIES[m.id]) });
await toInbox(page);
await has([11, 10, 8, 5, 4], 30_000);
await begun(page);
check('Primary is empty: our list has the mail of the other tabs', await ours(), [11, 10, 8, 5, 4]);
check("and Gmail's own empty list never showed", (await stages(page)).includes('native'), false);

report(b.errs);
await b.close();
