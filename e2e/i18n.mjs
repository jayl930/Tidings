// Gmail in another language, in a real browser on the stand-in for its page (e2e/lib/v2.mjs), here with the words of a
// Korean one: its menu calls the inbox 받은편지함, the rows carry a chip of that name, and Support is 지원. (Only English
// names were known once: 2026-12-12.)
// - That chip makes no bundle, and mail that has nothing else has no label.
// - It is not shown on the rows of a bundle, but is in "View all", where it tells mail of the inbox from archived mail.
// - The button that switches bundles off and on stands before Support all the same.
import { ACCOUNT, begun, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, panel, report, sight, toInbox, until } from './lib/v2.mjs';

const INBOX = '받은편지함';
const MENU = { inbox: INBOX, starred: '별표편지함', sent: '보낸편지함', drafts: '임시보관함', spam: '스팸함', trash: '휴지통' };
/** The page with these words in the place of its own. Each has to be there to be replaced, or nothing is tested. */
async function korean(setup) {
  let html = await fakeGmail(setup);
  for (const [was, is] of [
    ['<html>', '<html lang="ko">'],
    ['${h[0].toUpperCase() + h.slice(1)}', '${(' + JSON.stringify(MENU) + ')[h]}'],
    ['aria-label="Support"', 'aria-label="지원"'],
    ['!onlyInbox(words) ? "Inbox"', `!onlyInbox(words) ? "${INBOX}"`],
    ['f.inbox ? ["Inbox"]', `f.inbox ? ["${INBOX}"]`],
    // (The rows of the inbox have it as well.)
    ['paint(tr, f, ...system) {', `paint(tr, f, ...system) { if (!system.length && f.inbox) system = ["${INBOX}"];`],
  ]) {
    if (!html.includes(was)) throw new Error(`the page has no ${was}`);
    html = html.replaceAll(was, is);
  }
  return html;
}

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.goto(ELSEWHERE);
// ("View all" is for a pinned bundle.)
await b.keep(`settings:${ACCOUNT}`, { pinned: ['Receipts'] });
b.serve(await korean({ bar: true, quirks: { bySelf: 0 }, mails: [mail(5, { labels: ['Receipts'] }), mail(4), mail(3, { labels: ['Receipts'] }), mail(2, { labels: ['Work'] }), mail(1, { inbox: false, labels: ['Receipts'] })] }));
await page.goto(GMAIL + '#inbox');
await toInbox(page);
await begun(page);

check("Gmail's rows say it, each of the inbox", await page.evaluate((n) => [...document.querySelectorAll('div.nH.bkK tr.zA')].filter((r) => !r.closest('#tidings-list')).every((r) => r.querySelector('.at')?.getAttribute('title') === n), INBOX), true);
const bundles = async () => (await panel(page)).rows.map((r) => [r.key, r.count]);
check('the bundles: none of that name, and mail with nothing else has no label', (await bundles()).filter(([key]) => key !== 'home').sort(), [['label:Receipts', '2'], ['label:Work', '1'], ['nolabel', '1']]);
check('the on/off button stands right before Support', await page.evaluate(() => [document.getElementById('tidings-onoff')?.nextElementSibling?.className, document.querySelector('.gb_v.bGJ [role="button"]').getAttribute('aria-label')]), ['gb_v bGJ', '지원']);

/** Our rows, each with the chips that show on it. */
const chips = () => page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => [r.getAttribute('data-tidings-row'), ...[...r.querySelectorAll('.at')].filter((c) => c.checkVisibility()).map((c) => c.getAttribute('title'))]));
await clickBundle(page, 'label:Receipts');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 2);
check('in a bundle no row shows it', await chips(), [[idOf(5)], [idOf(3)]]);
await page.keyboard.press('v');
await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length === 3).catch(() => {});
check('in "View all" the ones in the inbox do', await chips(), [[idOf(5), INBOX], [idOf(3), INBOX], [idOf(1)]]);
check('and our list is what is on show', (await sight(page)).stage, 'list');
report(b.errs);
await b.close();
