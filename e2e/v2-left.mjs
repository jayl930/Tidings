// The page goes a moment after a key (the new structure): what the user asked for is done by the next tab all the same.
// An email of a further page of Gmail's is up in a tab that was loaded anew, so no list has a row of it, and is archived
// with e. The tab goes 30 ms later, and Gmail's server never heard of it. Opened on that same email again, Escape:
// - it is archived, once, and has no row in our list at any time;
// - the cursor is on the row that took its place;
// - nothing is written down any more (lib/app/owed.ts; every other way there is: lib/app/left.test.ts).
// In both layouts, with F5 and by another page and back.
// node e2e/v2-left.mjs <extension dir> <the old stand-in page> <out dir>
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, stageIs, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n, { unread: false }));
const IT = 4;
const AT = `${GMAIL}#inbox/${(1000 + IT).toString(16).padStart(16, '0')}`;
const upIs = (page, split) => stageIs(page, split ? 'read-split' : 'read').then(() => until(page, (id) => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(IT)));

for (const [split, way] of [[false, 'back'], [true, 'back'], [false, 'reload'], [true, 'reload']]) {
  const setup = { mails: MAILS, quirks: { bySelf: 0 }, split, page: 3 };
  const page = await b.ctx.newPage();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await page.evaluate(() => localStorage.clear());
  await switchTab(page, '1');
  b.serve(await fakeGmail(setup));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await begun(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, MAILS.length);
  // (The inbox is noted down for the next tab a moment after it was read.)
  await page.waitForTimeout(1500);
  // (Every page from here on has the mailbox as it was: nothing the one before told Gmail came through.)
  b.serve(await fakeGmail(setup), { same: true });
  await page.goto(ELSEWHERE);
  await page.goto(AT);
  await upIs(page, split);
  await page.keyboard.press('e');
  await page.waitForTimeout(30);
  if (way === 'back') {
    await page.goto(ELSEWHERE);
    await page.goto(AT);
  } else {
    await page.evaluate((at) => history.replaceState(null, '', at), AT);
    await page.reload();
  }
  await upIs(page, split);
  await page.waitForTimeout(500);
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => Number(r.getAttribute('data-tidings-row').split(':')[1]) - 1000 + (r.classList.contains('btb') ? '*' : '')).join(' '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const first = await rows();
  await until(page, (id) => !window.gmail.box.get(id).inbox, idOf(IT));
  await page.waitForTimeout(3000);
  const what = `${split ? 'split' : 'no split'}, ${way}`;
  check(`${what}: the cursor is on the row that took its place`, first.includes(`${IT - 1}*`), true);
  check(`${what}: it is archived once, and nothing is left to be done`, await page.evaluate(() => [window.gmail.did.map((d) => d.op.type), Object.keys(localStorage).filter((key) => key.startsWith('tidings-owed:')).length]), [['archive'], 0]);
  check(`${what}: our list is without it`, (await rows()).replace('*', ''), '8 7 6 5 3 2 1');
  await page.close();
}
report(b.errs);
await b.close();
