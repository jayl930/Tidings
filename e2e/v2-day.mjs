// What everybody gets, the new structure (lib/app/flag.ts), and the way back: an extension built to run it whatever flag.ts
// says (e2e/lib/day.mjs), in a browser where nobody asked for anything.
// - A tab runs the new structure alone.
// - "Use the earlier version", a line on the options page (lib/app/earlier.ts), is the user's way back. An open tab goes on
//   as it is, and runs the other structure once it is loaded again. Changed while no tab of Gmail's is open, the next one
//   is begun again by itself before Gmail has drawn anything, once.
// - The line looks like its neighbours (options-earlier.png, in the folder given as the last argument).
// - In the extension as it is built the line is there only where everybody gets the new structure.
import { dayBuild } from './lib/day.mjs';
import { check, fakeGmail, GMAIL, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const LINE = 'Use the earlier version';
const gmail = await fakeGmail({ mails: [5, 4, 3, 2, 1].map((n) => mail(n, { labels: n % 2 ? ['Work'] : [] })), quirks: { bySelf: 0 } });

/** Which structure a tab runs: what each puts on the page. */
const runs = (p) => p.evaluate(() => [document.querySelector('gmail-bundles-panel') && 'the earlier', document.getElementById('tidings-list') && 'the new'].filter(Boolean).join(' and '));
const isUp = {
  new: async (p) => (await stageIs(p, 'list'), runs(p)),
  earlier: async (p) => (await until(p, () => document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelector('.bun')), runs(p)),
};
/** The options page, opened by its address as from the extension's own menu. */
async function options(b) {
  const sw = b.ctx.serviceWorkers()[0] ?? (await b.ctx.waitForEvent('serviceworker'));
  const p = await b.ctx.newPage();
  await p.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
  await p.locator('main section').waitFor();
  return p;
}

// ---- the day ----
{
  const b = await launch(dayBuild());
  b.serve(gmail);
  const first = await options(b);
  check('the line is there before any Gmail was open: also where nothing of ours gets going in it', [await first.locator('h2').textContent(), await first.locator('label.row', { hasText: LINE }).count()], ['Nothing here yet', 1]);
  await first.close();
  let page = await b.ctx.newPage();
  await page.goto(GMAIL + '#inbox');
  check('nobody asked for anything: a tab runs the new structure alone', await isUp.new(page), 'the new');
  // (The settings of an account show up once its Gmail was open.)
  const opts = await options(b);
  for (let i = 0; i < 40 && !(await opts.locator('label.row', { hasText: 'Mark read as soon' }).count()); i++) {
    await opts.waitForTimeout(250);
    await opts.reload();
    await opts.locator('main section').waitFor();
  }
  const line = opts.locator('label.row', { hasText: LINE });
  const box = line.locator('input');
  check('the line is on the options page, and off', [await line.count(), await box.isChecked()], [1, false]);
  const look = (l) => l.evaluate((el) => ['.lbl', '.note', 'input'].map((s) => ((c, r) => [c.font, c.color, r.left, s === '.note' ? 0 : r.width * (s === 'input'), r.height].join())(getComputedStyle(el.querySelector(s)), el.querySelector(s).getBoundingClientRect())));
  check('an email is marked read as it opens where nobody ever set it, and the page says so', await opts.locator('label.row', { hasText: 'Mark read as soon' }).locator('input').isChecked(), true);
  check('it looks as its neighbour does', await look(line), await look(opts.locator('label.row', { hasText: 'Mark read as soon' })));
  await line.scrollIntoViewIfNeeded();
  await opts.screenshot({ path: `${out}/options-earlier.png`, fullPage: true });

  // ---- set with a tab open ----
  await line.click();
  await page.bringToFront();
  await page.waitForTimeout(500);
  check('set: the open tab goes on as it is', await runs(page), 'the new');
  await page.keyboard.press('j');
  await page.reload();
  check('loaded again it runs the earlier one', await isUp.earlier(page), 'the earlier');
  await page.close();

  // ---- taken back with none open ----
  await line.click();
  check('the line is off again', await box.isChecked(), false);
  page = await b.ctx.newPage();
  let loads = 0;
  page.on('request', (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && loads++);
  await page.goto(GMAIL + '#inbox').catch(() => {}); // (The tab is begun again under it.)
  check('taken back while no tab was open: the next one runs the new structure', await isUp.new(page), 'the new');
  check('it was begun again once', loads, 2);
  await page.reload();
  check('and the one after that at once', [await isUp.new(page), loads], ['the new', 3]);

  // ---- and set with none open ----
  await page.close();
  await line.click();
  page = await b.ctx.newPage();
  loads = 0;
  page.on('request', (r) => r.isNavigationRequest() && r.frame() === page.mainFrame() && loads++);
  await page.goto(GMAIL + '#inbox').catch(() => {});
  check('set while no tab was open: the next one runs the earlier structure', [await isUp.earlier(page), loads], ['the earlier', 2]);
  check('no error in any tab of that day', b.errs, []);
  await b.ctx.close();
}

// ---- the extension as it is built ----
const b = await launch(ext);
b.serve(gmail);
const page = await b.ctx.newPage();
await page.goto(GMAIL + '#inbox');
const now = await Promise.race([isUp.new(page).catch(() => ''), isUp.earlier(page).catch(() => '')]);
const opts = await options(b);
check('in the extension as it is built the line is there only once everybody gets the new structure', await opts.locator('label.row', { hasText: LINE }).count(), now === 'the new' ? 1 : 0);
report(b.errs);
await b.close();
