// The offer to archive the old mail of an inbox that was never cleared (lib/app/oldMail.ts), in the browser:
// - with Gmail's label rules applied first, in its own settings, and none that deletes; then the old mail goes, and what
//   is new or starred stays; Undo brings it back;
// - the card is seen in the panel, and is not there any more once it was closed and the tab is loaded again.
// Pictures of it are left in the folder given as the last argument.
import { ACCOUNT, check, fakeGmail, GMAIL, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext, '', { offer: true });
const DAY_MS = 86_400_000;
const at = (days, n) => 'thread-f:' + ((BigInt(Math.round(Date.now() - days * DAY_MS)) << 20n) + BigInt(n));
const RECENT = Array.from({ length: 12 }, (_, i) => ({ ...mail(900 - i, { labels: i % 3 ? ['Clients'] : ['Hiring'] }), id: at(1, 99 - i) }));
// (Old by the day the page's searches go by as well.)
const OLD = Array.from({ length: 130 }, (_, i) => ({ ...mail(800 - i, { labels: i % 2 ? ['Clients'] : [], starred: i === 7, unread: false }), id: at(500 + i, 0) }));
const FILTERS = [
  { match: 'subject:(Acme)', does: 'Apply label "Customers/Acme"', mails: 342 },
  { match: 'subject:(sale)', does: 'Delete it', mails: 2031 },
  { match: 'from:(someone@example.com)', does: 'Mark as read', mails: 9 },
];
b.serve(await fakeGmail({ mails: [...RECENT, ...OLD], page: 50, account: ACCOUNT, filters: FILTERS }));
const page = await b.ctx.newPage();
await page.goto(GMAIL + '#inbox');
await page.bringToFront();
await stageIs(page, 'list');
const card = page.locator('#tidings-panel .old');
const says = (words, ms = 60_000) => card.filter({ hasText: words }).waitFor({ timeout: ms });
const inbox = () => page.evaluate(() => [...window.gmail.box.values()].filter((f) => f.inbox).length);
const shot = (name) => page.screenshot({ path: `${out}/old-mail-${name}.png`, clip: { x: 0, y: 300, width: 640, height: 500 } });

await says('About 130 emails.');
await shot('offer');
await card.getByRole('button', { name: 'Archive' }).click();
await says('Applying your label rules');
await says('Archiving old mail');
await shot('moving');
check('the label rules went first, and no other', await page.evaluate(() => window.gmail.settings.saved), [[0, true]]);
await says('129 emails archived');
await shot('done');
check('what is new or starred stays', await inbox(), 13);
await card.getByRole('button', { name: 'Undo' }).click();
await says('129 emails back in the inbox');
check('Undo brings all of it back', await inbox(), 142);
await card.getByRole('button', { name: 'Close' }).click();
await until(page, () => !document.querySelector('#tidings-panel').shadowRoot.querySelector('.old'));
await page.reload();
await stageIs(page, 'list');
await page.waitForTimeout(6000);
check('it is not made again', await card.count(), 0);

report(b.errs);
await b.close();
