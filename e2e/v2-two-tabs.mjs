// Two tabs of one mailbox in one browser (the new structure): what Gmail was not told of in one of them stands written
// down for that one alone (lib/app/owedNotes.ts), and which tabs are there is known by the browser's own locks
// (lib/app/tabs.ts). Both pages have the browser's storage and its locks together, as two tabs of the user's have.
// - e e z z in the one, with an email up that Gmail cannot leave. The other is loaded meanwhile: it touches nothing.
// - The first is closed: the other brings both mails back, once, and nothing is written down any more.
// - The same, but the first is loaded anew: it does it itself, and the other one does nothing.
// (Each page has a mailbox of its own, made as the other one's is at that moment: two pages cannot share one here.)
// node e2e/v2-two-tabs.mjs <extension dir> <the old stand-in page> <out dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const N = 12;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const SETUP = { quirks: { bySelf: 0 }, split: true };
const rowsAre = (page, n) => until(page, (is) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === is, n);
const upIs = (page, n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
/** The notes there are: how many tabs have one, and what is in them. */
const notes = (page) =>
  page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith('tidings-owed:'));
    return [keys.length, keys.flatMap((key) => JSON.parse(localStorage.getItem(key))).map((o) => `${o.op?.type ?? 'archive'} ${Number(o.id.split(':')[1]) - 1000}`)];
  });
const did = (page) => page.evaluate(() => window.gmail.did.map((d) => `${d.op.type} ${d.ids.map((id) => Number(id.split(':')[1]) - 1000)}`));
const inGmail = (page) => page.evaluate(() => window.gmail.query('inbox').length);

/** A tab of the new structure on the mailbox as it is by now. `as`: the tab whose mailbox that is. */
async function tab(as) {
  const page = await b.ctx.newPage();
  await page.setViewportSize({ width: 1274, height: 911 });
  const mails = as ? await as.evaluate(() => window.gmail.order.map((id) => window.gmail.box.get(id))) : MAILS;
  if (!as) b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ ...SETUP, mails }), { same: !!as });
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await rowsAre(page, mails.filter((m) => m.inbox).length);
  return page;
}
/** The first two are archived with e and brought back with z, the third is up and has text selected in it: Gmail has both archived, and is not to leave the email for them. */
async function broughtBack(page) {
  await page.bringToFront();
  await page.keyboard.press('Enter');
  await upIs(page, N);
  for (const n of [N - 1, N - 2]) {
    await page.keyboard.press('e');
    await upIs(page, n);
    await page.waitForTimeout(600);
  }
  await until(page, (n) => window.gmail.query('inbox').length === n, N - 2);
  await page.evaluate(() => {
    document.querySelector('div.bBe')?.click();
    getSelection().selectAllChildren(document.querySelector('div[role="main"] div.a3s'));
  });
  await page.waitForTimeout(400);
  await page.keyboard.press('z');
  await page.waitForTimeout(100);
  await page.keyboard.press('z');
  await rowsAre(page, N);
}
const OWED = [`inbox ${N - 1}`, `inbox ${N}`];

// ---- the other tab is loaded while the first is there, and the first is closed ----
const one = await tab();
await broughtBack(one);
check('both are written down', await notes(one), [1, OWED]);
const two = await tab(one);
await two.waitForTimeout(4000);
check('the tab that was loaded meanwhile leaves that to the other', [await did(two), await inGmail(two), await notes(two)], [[], N - 2, [1, OWED]]);
check('and the first has not told Gmail', await inGmail(one), N - 2);
await one.close();
const from = Date.now();
await until(two, (n) => window.gmail.query('inbox').length === n, N, 40_000);
console.log(`     both are back in Gmail ${Date.now() - from} ms after the first tab was closed`);
await rowsAre(two, N);
await two.waitForTimeout(3000);
check('it does it once the first is closed, each once', [(await did(two)).sort(), await notes(two)], [OWED, [0, []]]);

// ---- the first is loaded anew, with the other one there ----
await two.close();
const first = await tab();
await broughtBack(first);
const other = await tab(first);
const mails = await first.evaluate(() => window.gmail.order.map((id) => window.gmail.box.get(id)));
b.serve(await fakeGmail({ ...SETUP, mails }), { same: true });
await first.bringToFront();
await first.reload();
await until(first, (n) => window.gmail?.query('inbox').length === n, N, 40_000);
await other.waitForTimeout(14_000);
check('loaded anew it does it itself, and the other one nothing', [(await did(first)).sort(), await did(other), await notes(first)], [OWED, [], [0, []]]);

report(b.errs);
await b.close();
