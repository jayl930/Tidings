// The switch between the structure in use and the new one (lib/app/flag.ts), in a real browser with the
// extension loaded:
// - with nothing switched, a tab runs the one that everybody gets (the word in lib/app/flag.ts) and nothing of the other;
// - switched on for one tab (its own storage, as a live check does it), that tab runs the new structure alone:
//   Gmail's column is out of sight before Gmail has built anything, our own list is the first list to show,
//   and nothing of the structure in use is on the page; the tab stays switched through a reload;
// - another tab is not switched by that;
// - switched on for the browser, a new tab runs the new structure, and a tab switched off stays as it was;
// - a tab switched to neither runs nothing of ours at all: Gmail as it is, to measure against.
import fs from 'node:fs';
import { header, check, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, resting, sight, stageIs, stages, switchTab, toInbox, until, V2_KEY } from './lib/v2.mjs';

const ext = process.argv[2];
const inUse = fs.readFileSync(process.argv[3], 'utf8');
const fresh = await fakeGmail({ mails: [5, 4, 3, 2, 1].map((n) => mail(n)), lateMs: 500, quirks: { bySelf: 0 } });
const b = await launch(ext);
const page = await b.ctx.newPage();

/** What each structure puts on the page. */
const marks = (p) =>
  p.evaluate(() => ({
    panel: !!document.querySelector('gmail-bundles-panel'),
    firstLoad: !!document.getElementById('gmail-bundles-first-load'),
    stage: document.documentElement.getAttribute('data-tidings-stage'),
    list: !!document.getElementById('tidings-list'),
  }));
const panelUp = (p) => until(p, () => !!document.querySelector('gmail-bundles-panel'));
const OLD = { panel: true, firstLoad: true, stage: null, list: false };
/** The tab is loaded anew, on Gmail's inbox. (Loaded again where it is, it would start on a search: the structure in use has its Home there.) */
const anew = async (p) => {
  await p.goto(ELSEWHERE);
  await p.goto(GMAIL + '#inbox');
};

const NEW = { panel: false, firstLoad: false, stage: 'list', list: true };
const everybody = /const EVERYBODY: 'old' \| 'new' = '(old|new)';/.exec(fs.readFileSync(new URL('../lib/app/flag.ts', import.meta.url), 'utf8'))[1];
/** A tab that nobody switched is loaded. */
const plain = async (p) => {
  b.serve(everybody === 'new' ? fresh : inUse);
  await p.goto(GMAIL + '#inbox');
  await (everybody === 'new' ? stageIs(p, 'list') : panelUp(p));
};

// ---- nothing switched ----
await plain(page);
check('with nothing switched the tab runs what everybody gets', await marks(page), everybody === 'new' ? NEW : OLD);

// ---- switched on for this tab ----
await switchTab(page, '1');
b.serve(fresh);
await page.reload({ waitUntil: 'commit' });
// Gmail builds its page half a second after the document is there: its column is out of sight before that.
const early = await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'boot' && !window.gmail, null, 3000).then(
  () => true,
  () => false,
);
check("Gmail's column is kept out of sight before Gmail has built anything", early, true);
await stageIs(page, 'list');
check('the stage went from the first moment to our list, with nothing in between', (await stages(page)).filter((s) => s !== null), ['boot', 'list']);
check('the tab runs the new structure alone', await marks(page), NEW);
check('nothing marks the page as the structure in use does', await page.evaluate(() => document.documentElement.hasAttribute('data-gb-ready')), false);
check('it starts on Home', (await header(page)).name, 'Home');
await toInbox(page);
const s = await sight(page);
check('our list has the inbox, newest first', s.rows, [5, 4, 3, 2, 1].map(idOf));
check('the cursor is on the first row', s.cursor, [idOf(5)]);
check("Gmail's column has given way to it", [s.list > 0, s.column], [true, 0]);

// ---- through a reload ----
await page.reload();
await stageIs(page, 'list');
check('the tab stays switched through a reload', (await marks(page)).panel, false);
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

// ---- another tab ----
const other = await b.ctx.newPage();
await plain(other);
check('another tab is not switched by it', await marks(other), everybody === 'new' ? NEW : OLD);

// ---- switched on for the browser ----
await other.evaluate((key) => localStorage.setItem(key, '1'), V2_KEY);
b.serve(fresh);
await anew(other);
await stageIs(other, 'list');
check('switched on for the browser, a tab runs the new structure', await marks(other), NEW);
// A tab switched off stays with the structure in use.
await switchTab(page, '0');
b.serve(inUse);
await page.reload();
await panelUp(page);
check('a tab switched off runs the structure in use, whatever the browser says', await marks(page), OLD);
await other.evaluate((key) => localStorage.removeItem(key), V2_KEY);

// ---- neither, for one tab ----
await switchTab(page, 'none');
b.serve(fresh);
await anew(page);
await until(page, () => document.querySelectorAll('div[role="main"] tr.zA').length === 5);
check('a tab switched to neither runs nothing of ours', await marks(page), { panel: false, firstLoad: false, stage: null, list: false });
check('nothing was ever said about what is on show there', await stages(page), [null]);
check(
  "Gmail's own list is in sight there",
  await page.evaluate(() => {
    const column = document.querySelector('div.nH.bkK');
    return [getComputedStyle(column).visibility, column.getBoundingClientRect().width > 0];
  }),
  ['visible', true],
);

report(b.errs);
await b.close();
