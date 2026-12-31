// The lists of Gmail's own views (Sent, Drafts...) in our look (lib/engine/dress.ts), in a real browser with the extension
// loaded:
// - over the list stands a header with the view's icon and name, as high as the one over a bundle and with its name in the
//   same place; Gmail is told to measure its page again as it comes and as it goes;
// - a row looks as one of our list does;
// - an email opened from that list has no such header, and nothing of it is left on the inbox (screenshot: view-sent.png, in
//   the folder given as the last argument).
import { check, launch, report, stageIs, until } from './lib/v2.mjs';
import { paneling, SETTINGS } from './lib/paneling.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext);
const page = await b.ctx.newPage();
const { open } = paneling(b, page);

/** The header on show, over our list or over Gmail's, and its first row. */
const seen = (list) =>
  page.evaluate((of) => {
    const r = (e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height].map((n) => Math.round(n * 10) / 10); };
    const head = document.querySelector(of === 'ours' ? '#tidings-list > .tidings-head' : '#tidings-view-head');
    const h1 = head?.shadowRoot.querySelector('h1');
    const row = document.querySelector(of === 'ours' ? '#tidings-list tr.zA' : 'div.bkK div[role="main"] tr.zA');
    const s = row && getComputedStyle(row);
    const cell = row && getComputedStyle(row.querySelector('td.yX'));
    return {
      name: h1?.textContent,
      head: head && r(head),
      h1: h1 && r(h1).slice(0, 2),
      font: h1 && getComputedStyle(h1).font,
      row: row && [r(row)[0], r(row)[2], s.borderRadius, s.backgroundColor, s.boxShadow, cell.paddingLeft, cell.borderBottomWidth],
    };
  }, list);
const press = (title) => page.evaluate((want) => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.view')].find((v) => v.title === want).click(), title);
const named = (name) => until(page, (want) => (document.querySelector('#tidings-view-head')?.shadowRoot.querySelector('h1')?.textContent ?? null) === want, name);

await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await b.keep('prefs', {});
await open();
await page.evaluate(() => document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Work"]').click());
await until(page, () => document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1').textContent === 'Work');
await page.mouse.move(700, 790);
await page.waitForTimeout(400);
const ours = await seen('ours');
await page.evaluate(() => { window.__sized = 0; addEventListener('resize', () => window.__sized++); });
/** Everything ends where it should: the card where the panel does, and the panel in the window. */
const ends = () => page.evaluate(() => ['#tidings-panel', 'div.bkK > div.nH'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().bottom)));
const words = () => page.evaluate(() => [document.documentElement.hasAttribute('data-tidings-dressed'), !!document.getElementById('tidings-view-head')]);

// (Gmail's own sheet: as high as the window leaves its list without a header of ours, live 2026-12-31.)
await page.addStyleTag({ content: 'div.bkK div.Tm div.bGI { flex: none; height: calc(100vh - 80px); }' });
await press('Sent');
await stageIs(page, 'native');
await named('Sent');
await page.waitForTimeout(400);
const sent = await seen('theirs');
check('over Sent stands a header like that of a bundle, its name in the same place', [sent.name, sent.head, sent.h1, sent.font], ['Sent', ours.head, ours.h1, ours.font]);
check('its rows look as ours do', sent.row, ours.row);
check('Gmail measured its page again, and all of it ends where it did', [await page.evaluate(() => window.__sized > 0), await ends(), await page.evaluate(() => Math.round(document.querySelector('div.bkK div[role="main"]').getBoundingClientRect().bottom))], [true, [784, 784], 784]);
await page.screenshot({ path: `${out}/view-sent.png` });

await press('Drafts');
await named('Drafts');
check('from one view to the next the header stays, and says the other name', [(await seen('theirs')).name, await words()], ['Drafts', [true, true]]);
await press('Sent');
await named('Sent');

// ---- an email opened from it ----
await page.locator('div.bkK div[role="main"] tr.zA').nth(1).click();
await until(page, () => !!document.querySelector('div.bkK h2.hP') && !document.getElementById('tidings-view-head'));
check('an email opened from the list has no header of ours', [await words(), await ends()], [[false, false], [784, 784]]);
await page.goBack();
await named('Sent');
check('and it is there again with the list', await words(), [true, true]);

// ---- back on the inbox ----
await page.evaluate(() => document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Work"]').click());
await stageIs(page, 'list');
check('on the inbox nothing of it is left', await words(), [false, false]);

report(b.errs);
await b.close();
