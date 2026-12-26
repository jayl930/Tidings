// e on Home with the email up beside the list, in Gmail's split layout and in the new structure: the email stays up as
// it is, where it was scrolled to, and the tab's history with it. Gmail leaves its reader by itself for an email it is
// told to archive there, so it is told once the reading is over (the head of lib/core/runner.ts). In a real browser with
// the extension loaded and the tab switched to it (e2e/lib/v2.mjs), every picture the browser painted read for what is in
// it (e2e/lib/insight.mjs).
// - e, and z after it: no picture is without the email, and Gmail is told nothing.
// - e and j, e and Esc: Gmail is told of each, and the next email is up, or the list alone. The rows stay in their card.
// - e, and the tab is loaded anew in the middle of the reading: the next page tells Gmail, once it is over there. What
//   Gmail was told a moment before and lost with the page is made again at once, while the email is read.
// node e2e/v2-home-archive.mjs <extension dir>
import { COLORS, insight } from './lib/insight.mjs';
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const eyes = await insight(page);
const press = (key) => page.keyboard.press(key);
const MAILS = [9, 8, 7].map((n) => mail(n, { starred: true }));
const BOTH = 'an email and our rows';
/** Emails that are longer than the pane is high. */
const LONG = 'div.a3s { height: 3000px; }';

/**
 * How things stand: the email that is up, where its text stands in the window, the tab's history, and what says that mail
 * is in the inbox. (How far it is scrolled is another number once the line of its chips is not as high any more: the
 * browser holds what is in sight where it is.)
 */
const how = () =>
  page.evaluate(() => {
    const seen = (el) => !!el?.checkVisibility();
    const n = (id) => Number(id?.slice(9)) - 1000;
    const h2 = [...document.querySelectorAll('div[role="main"] h2.hP')].find(seen);
    const chip = [...(h2?.parentElement.querySelectorAll('.hN') ?? [])].find((c) => c.getAttribute('data-name') === 'Inbox');
    return {
      email: h2 ? n(h2.getAttribute('data-thread-perm-id')) : null,
      text: h2 ? Math.round(h2.closest('div.Tm').querySelector('.a3s').getBoundingClientRect().top) : null,
      steps: history.length,
      address: location.hash,
      says: seen(chip),
      rows: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => `${n(r.getAttribute('data-tidings-row'))}${r.querySelector('.at[title="Inbox"]') ? ' Inbox' : ''}`),
      told: window.gmail.did.map((d) => `${d.op.type} ${d.ids.map(n).join(' ')}`),
    };
  });
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && window.gmail.opened === id, idOf(n));
/** The same where our list has no row for it: at the full width, or beside the list. */
const upAlone = (n) => until(page, (id) => window.gmail.opened === id && !!document.querySelector('div[role="main"] h2.hP')?.checkVisibility(), idOf(n));
const told = (n) => until(page, (n) => window.gmail.did.length === n, n);

b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
await switchTab(page, '1');
b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true }, COLORS + LONG));
await page.goto(GMAIL + '#inbox');
await begun(page);
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 3);
await press('Enter');
await upIs(9);
await page.waitForTimeout(1200);
await page.evaluate(() => void (document.querySelector('div.Tm').scrollTop = 700));
await page.waitForTimeout(300);

const before = await how();
check('the email is up beside the list, scrolled', [before.email, before.text < 0, before.says, before.rows], [9, true, true, ['9 Inbox', '8 Inbox', '7 Inbox']]);
await eyes.seen();
await press('e');
await page.waitForTimeout(2500);
check('e: no picture is without the email', await eyes.seen(), [BOTH]);
check('it is up as it was, and nothing says that it is in the inbox', await how(), { ...before, says: false, rows: ['9', '8 Inbox', '7 Inbox'] });
await press('z');
await page.waitForTimeout(1500);
check('z: no picture is without the email', await eyes.seen(), [BOTH]);
check('all is as before the e, and Gmail has heard of nothing', await how(), before);

await press('e');
await page.waitForTimeout(300);
await press('j');
await upIs(8);
await told(1);
await page.waitForTimeout(800);
const next = await how();
check('e and j: the next email is up, and Gmail has archived the one before', [next.email, next.says, next.rows, next.told], [8, true, ['9', '8 Inbox', '7 Inbox'], ['archive 9']]);

await press('e');
await page.waitForTimeout(300);
await press('Escape');
await told(2);
await page.waitForTimeout(800);
const alone = await how();
check('e and Esc: the list, with both rows still in it, and Gmail has archived both', [alone.email, alone.rows, alone.told], [null, ['9', '8', '7 Inbox'], ['archive 9', 'archive 8']]);

await press('j');
await press('Enter');
await upIs(7);
await page.waitForTimeout(500);
await press('e');
await page.waitForTimeout(500);
check('e on the last one: Gmail is not told yet', (await how()).told, ['archive 9', 'archive 8']);
// (The page begins anew with its three mails, as if Gmail had lost with the tab what it was told in the last seconds: the
// real one holds that back for up to 20 s. So the next page finds the two it was told of in the inbox, and archives them
// once more. It leaves the email for that, and has it up again. The one that was being read is being read still, for the
// tab is opened on it, and Gmail is told once that is over, as before. Such a tab shows the whole inbox: the email, which
// is not in it, has all the width.)
await page.reload();
await until(page, (id) => window.gmail?.opened === id, idOf(7));
await told(2);
await upAlone(7);
await page.waitForTimeout(3000);
const again = await how();
check('loaded anew in the middle of the reading: the email is up again, what Gmail had lost is made again, and it is not told of this one yet', [again.email, again.rows, [...again.told].sort()], [7, [], ['archive 8', 'archive 9']]);
await press('Escape');
await told(3);
await page.waitForTimeout(1500);
const anew = await how();
check('and Esc: the list, and Gmail archives it, and nothing else', [anew.email, anew.rows, anew.told.slice(2)], [null, [], ['archive 7']]);

await eyes.stop();
report(b.errs);
await b.close();
