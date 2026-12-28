// The extension begins in a tab, in a real browser with the extension loaded:
// - Gmail's column is out of sight before Gmail has built anything, our own list is the first list to show, on Home;
// - loaded again while Gmail is at a search of ours behind the list, the tab is on the screen it was on;
// - a tab that was told to be Gmail without us (lib/app/flag.ts) runs nothing of ours at all, to measure against, through
//   reloads, and another tab is not told by that.
import { check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, header, idOf, launch, mail, report, resting, sight, stageIs, stages, toInbox, until, withoutUs } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
b.serve(await fakeGmail({ mails: [5, 4, 3, 2, 1].map((n) => mail(n)), lateMs: 500, quirks: { bySelf: 0 } }));
const page = await b.ctx.newPage();

/** What of ours is on the page. */
const marks = (p) => p.evaluate(() => ({ stage: document.documentElement.getAttribute('data-tidings-stage'), panel: !!document.getElementById('tidings-panel'), list: !!document.getElementById('tidings-list') }));
const OURS = { stage: 'list', panel: true, list: true };

await page.goto(GMAIL + '#inbox', { waitUntil: 'commit' });
// Gmail builds its page half a second after the document is there: its column is out of sight before that.
const early = await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'boot' && !window.gmail, null, 3000).then(
  () => true,
  () => false,
);
check("Gmail's column is kept out of sight before Gmail has built anything", early, true);
await stageIs(page, 'list');
check('the stage went from the first moment to our list, with nothing in between', (await stages(page)).filter((s) => s !== null), ['boot', 'list']);
check('our panel and our list are there', await marks(page), OURS);
check('it starts on Home', (await header(page)).name, 'Home');
await toInbox(page);
const s = await sight(page);
check('our list has the inbox, newest first', s.rows, [5, 4, 3, 2, 1].map(idOf));
check('the cursor is on the first row', s.cursor, [idOf(5)]);
check("Gmail's column has given way to it", [s.list > 0, s.column], [true, 0]);

// ---- through a reload ----
await page.reload();
await stageIs(page, 'list');
// Gmail is behind our list for us, at the search for Home: the tab is loaded again at that very address. It comes up on
// the screen it was on (lib/app/lastView.ts), and that is the whole inbox here: they went there, not to a search.
const amid = async () => {
  await until(page, () => location.hash.startsWith('#search/'));
  await page.reload();
  await stageIs(page, 'list');
  const [name, went] = [(await header(page)).name, (await stages(page)).filter((s) => s !== null)];
  return [name, went, (await sight(page)).rows];
};
check('loaded again on the whole inbox while Gmail was at a search of ours, it is on that, not on what was searched for', await amid(), ['Inbox', ['boot', 'list'], [5, 4, 3, 2, 1].map(idOf)]);
await clickBundle(page, 'home');
await resting(page);
await page.reload();
await stageIs(page, 'list');
check('and on Home it begins on Home', (await amid()).slice(0, 2), ['Home', ['boot', 'list']]);
await resting(page);

// ---- Gmail without us, for one tab ----
await withoutUs(page);
await page.goto(ELSEWHERE);
await page.goto(GMAIL + '#inbox');
for (const when of ['', ', loaded again too']) {
  if (when) await page.reload();
  await until(page, () => document.querySelectorAll('div[role="main"] tr.zA').length === 5);
  await page.waitForTimeout(1000);
  check(`a tab that is to be Gmail without us runs nothing of ours${when}`, await marks(page), { stage: null, panel: false, list: false });
  check(`nothing was ever said about what is on show there${when}`, await stages(page), [null]);
  check(
    `Gmail's own list is in sight there${when}`,
    await page.evaluate(() => {
      const column = document.querySelector('div.nH.bkK');
      return [getComputedStyle(column).visibility, column.getBoundingClientRect().width > 0];
    }),
    ['visible', true],
  );
}
const other = await b.ctx.newPage();
await other.goto(GMAIL + '#inbox');
await stageIs(other, 'list');
check('another tab is as every tab is', await marks(other), OURS);

report(b.errs);
await b.close();
