// The user's labels on the options page (lib/labels), beside a tab of Gmail's, in a real browser with the extension loaded:
// - "Manage labels" in the panel's menu opens the page there, with the labels as they are inside one another, their colours,
//   and folded or not;
// - a label is made, renamed, moved, coloured and deleted in Gmail's own settings; the tab is where it was afterwards, the
//   panel has the new names, and what is pinned goes along;
// - two labels with the same last part under different ones are never taken for each other;
// - after a form or its question the focus is where the user was;
// - a name that is taken, and a question of Gmail's that names something else, leave everything as it is, and the page says
//   so (screenshots: labels-open.png, labels-delete.png, in the folder given as the last argument).
import { ACCOUNT, check, fakeGmail, GMAIL, launch, mail, report, stageIs, until } from './lib/v2.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext);
const read = { unread: false };
const MAILS = [mail(5, { labels: ['Projects/On-site/Acme'] }), mail(4, { labels: ['Finance'], ...read }), mail(3, { labels: ['Projects/Cloud'], ...read }), mail(2, read), mail(1, { labels: ['Finance/Acme'], ...read })];
const LABELS = [
  ['Finance', '#1e53b8'], ['Finance/Acme', null], ['Finance/Receipts', '#a479e2'],
  ['Projects', '#16a765'], ['Projects/Cloud', null], ['Projects/On-site', null], ['Projects/On-site/Acme', '#ff7537'], ['Projects/On-site/Globex', null, false],
  ['Travel', null],
];
b.serve(await fakeGmail({ mails: MAILS, account: ACCOUNT, labelList: LABELS, quirks: { bySelf: 0 } }));
await b.keep('settings:' + ACCOUNT, { pinned: ['Projects/On-site/Acme', 'Finance'], hidden: ['Projects/Cloud'] });
const page = await b.ctx.newPage();
await page.goto(GMAIL + '#inbox');
await stageIs(page, 'list');
const panel = page.locator('#tidings-panel');
await panel.locator('[data-key="label:Finance"]').click();
const steps = await page.evaluate(() => history.length);

await panel.locator('.foot .dots').click();
const [options] = await Promise.all([b.ctx.waitForEvent('page'), panel.locator('.menu .mi', { hasText: 'Manage labels' }).click()]);
options.on('pageerror', (e) => b.errs.push('options: ' + e));
await options.setViewportSize({ width: 1240, height: 900 });
await options.locator('.tree li').first().waitFor();

const tree = () => options.$$eval('.tree > li', (all) => all.map((li) => '  '.repeat(+li.style.getPropertyValue('--deep')) + li.querySelector('.nm').textContent));
const gmail = () => page.evaluate(() => window.gmail.settings.labels.now.map(([p, c]) => (c ? `${p} ${c}` : p)));
const settings = () => options.evaluate(async (k) => { const s = (await chrome.storage.sync.get(k))[k]; return [s.pinned, s.hidden]; }, 'settings:' + ACCOUNT);
const label = (path) => options.locator(`.nm[title="${path}"]`);
const form = options.locator('form.edit');
const idle = () => form.waitFor({ state: 'detached', timeout: 15000 });
const said = async () => (await options.locator('.wrong').waitFor({ timeout: 15000 }), (await options.locator('.wrong').textContent()).trim());
/** Where the keys are on the page: a label, or what else says so. */
const at = () => options.evaluate(() => document.activeElement.title || document.activeElement.textContent.trim());
/** The tab is back where it was. */
const back = async () => (await until(page, () => location.hash === '#inbox', null, 5000), [await page.evaluate(() => document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1').textContent), (await page.evaluate(() => history.length)) - steps, await page.evaluate(() => document.querySelectorAll('[role="alertdialog"], .J-M:has(table[role="grid"]), .aqdrmf-Kf').length)]);
const HOME = ['Finance', 0, 0];

check('"Manage labels" opens the page on the labels, as they are inside one another', [new URL(options.url()).hash, await tree()], ['#labels', ['Finance', '  Acme', '  Receipts', 'Projects', '  Cloud', '  On-site', '    Acme', '    Globex', 'Travel']]);
check("in Gmail's colours", await options.$$eval('.tree .sq', (all) => all.map((x) => x.style.background).filter(Boolean)), ['rgb(30, 83, 184)', 'rgb(164, 121, 226)', 'rgb(22, 167, 101)', 'rgb(255, 117, 55)']);
await options.locator('.tree li', { has: label('Projects') }).locator('.fold').click();
check('one that is folded hides those inside it', await tree(), ['Finance', '  Acme', '  Receipts', 'Projects', 'Travel']);
await options.locator('.tree li', { has: label('Projects') }).locator('.fold').click();
check('the tab is where it was', await back(), HOME);

// ---- a new one ----
await options.locator('.btn.new').click();
await options.keyboard.type('Hotels');
await form.locator('select').selectOption('Travel');
await form.locator('[aria-label="#b6cff5"]').click();
await options.keyboard.press('Tab');
await form.locator('.btn.filled').click();
await idle();
check('a new label inside another, with a colour', [(await gmail()).slice(-2), (await tree()).slice(-2), await back()], [['Travel', 'Travel/Hotels #b6cff5'], ['Travel', '  Hotels'], HOME]);

// ---- renamed, moved, coloured ----
await label('Projects/On-site/Acme').click();
await options.screenshot({ path: `${out}/labels-open.png` });
await form.locator('input').fill('Initech');
await form.locator('select').selectOption('Finance');
await form.locator('[aria-label="#1e53b8"]').click();
await form.locator('.btn.filled').click();
await idle();
check('a label is renamed, moved and coloured at once, and what is pinned goes along', [(await gmail()).filter((l) => /Acme|Initech/.test(l)), await settings(), await back()], [['Finance/Acme', 'Finance/Initech #1e53b8'], [['Finance/Initech', 'Finance'], ['Projects/Cloud']], HOME]);
check('the focus is on it', await at(), 'Finance/Initech');
await page.bringToFront();
await until(page, () => !document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Projects/On-site/Acme"]'), null, 8000).catch(() => {});
check('the panel has it by its new name, with its mail', await page.evaluate(() => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.bun[data-key^="label:"]')].map((x) => x.getAttribute('data-key').slice(6)).sort()), ['Finance', 'Finance/Acme', 'Finance/Initech']);

await options.bringToFront();
await label('Projects').click();
await form.locator('input').fill('Clients');
await form.locator('[aria-label="#ff7537"]').click();
await form.locator('input').press('Enter');
await idle();
check('those inside go along with it, and keep their own colours', [(await gmail()).filter((l) => /^Clients|^Projects/.test(l)), await settings()], [['Clients #ff7537', 'Clients/Cloud', 'Clients/On-site', 'Clients/On-site/Globex'], [['Finance/Initech', 'Finance'], ['Clients/Cloud']]]);

await label('Clients/On-site/Globex').click();
check('one that Gmail does not list at the left has no colours to choose', [await form.locator('.tints').count(), await form.locator('.note').count()], [0, 1]);
await options.keyboard.press('Escape');
check('after Escape the focus is on the label', await at(), 'Clients/On-site/Globex');
await label('Finance/Receipts').click();
await form.locator('.plain').click();
await form.locator('.btn.filled').click();
await idle();
check('a colour is taken off', (await gmail()).filter((l) => /Receipts/.test(l)), ['Finance/Receipts']);

// ---- what cannot be ----
await label('Finance/Acme').click();
await form.locator('input').fill('receipts');
await form.locator('.btn.filled').click();
check('a name that is taken is told at once', await said(), 'There is a label with this name already.');
await page.evaluate(() => window.gmail.settings.labels.put([['Finance/Later', null]]));
await form.locator('input').fill('Later');
await form.locator('.btn.filled').click();
await until(options, () => /chosen already exists/.test(document.querySelector('.wrong')?.textContent), null, 15000).catch(() => {});
check('and one only Gmail knows of in its words; nothing is changed or left open', [await said(), (await gmail()).filter((l) => /^Finance/.test(l)), await back()], ['The label name you have chosen already exists. Please try another name:', ['Finance #1e53b8', 'Finance/Acme', 'Finance/Initech #1e53b8', 'Finance/Later', 'Finance/Receipts'], HOME]);
await options.keyboard.press('Escape');

// ---- deleted ----
const ask = options.locator('dialog.ask');
await label('Finance/Acme').click();
await form.locator('.btn.danger').click();
await ask.locator('.btn.text').click();
check('nothing is deleted before the user said so twice, and the focus is on Delete again', [(await gmail()).includes('Finance/Acme'), await at()], [true, 'Delete']);
await page.evaluate(() => (window.gmail.settings.labels.strange = 'words'));
await form.locator('.btn.danger').click();
await ask.locator('.btn.gone').click();
check('nor where Gmail asks about something else', [await said(), (await gmail()).includes('Finance/Acme'), await back()], ['Gmail asked about something else. Nothing was deleted.', true, HOME]);
await page.evaluate(() => (window.gmail.settings.labels.strange = 'longer'));
await form.locator('.btn.danger').click();
await ask.locator('.btn.gone').click();
check('nor where it names one that only begins like it', [await said(), (await gmail()).includes('Finance/Acme'), await back()], ['Gmail asked about something else. Nothing was deleted.', true, HOME]);
await page.evaluate(() => (window.gmail.settings.labels.strange = null));
await form.locator('.btn.danger').click();
await ask.locator('.btn.gone').click();
await idle();
check('a label is deleted, and the focus is on the one in its place', [(await gmail()).includes('Finance/Acme'), await at(), await back()], [false, 'Finance/Initech', HOME]);
await page.evaluate(() => window.gmail.settings.labels.put([['Clients/New', null]]));
await label('Clients').click();
await form.locator('.btn.danger').click();
check('one with others inside names them', await ask.locator('li').allTextContents(), ['Cloud', 'On-site', 'On-site/Globex']);
await options.screenshot({ path: `${out}/labels-delete.png` });
await ask.locator('.btn.gone').click();
check('one more came inside meanwhile: nothing is deleted', [await said(), (await gmail()).filter((l) => /^Clients/.test(l)).length], ['Your labels changed in Gmail meanwhile. Nothing was deleted.', 5]);
await form.locator('.btn.danger').click();
await ask.locator('.btn.gone').click();
await idle();
check('then all of them go, and out of what is hidden', [await gmail(), await tree(), await settings(), await back()], [['Finance #1e53b8', 'Finance/Initech #1e53b8', 'Finance/Later', 'Finance/Receipts', 'Travel', 'Travel/Hotels #b6cff5'], ['Finance', '  Initech', '  Later', '  Receipts', 'Travel', '  Hotels'], [['Finance/Initech', 'Finance'], []], HOME]);

// ---- two tabs ----
// (Each tab of the stand-in has labels of its own: the other one never hears of what is done in the first.)
const other = await b.ctx.newPage();
await other.goto(GMAIL + '#inbox');
await stageIs(other, 'list');
const its = () => other.evaluate(() => window.gmail.settings.labels.now.length);
await options.bringToFront();
await label('Finance/Later').click();
await form.locator('[aria-label="#16a765"]').click();
await form.locator('.btn.filled').click();
await idle();
check('with two tabs the one that did the last step does the next', [(await gmail()).includes('Finance/Later #16a765'), await its(), await tree()], [true, LABELS.length, ['Finance', '  Initech', '  Later', '  Receipts', 'Travel', '  Hotels']]);
await page.close();
await label('Finance/Later').click();
await form.locator('input').fill('Sooner');
await form.locator('.btn.filled').click();
check('one that does not know the label says so, and the page keeps the labels it has', [await said(), await its(), await tree()], ['The open Gmail tab does not have the label “Finance/Later”. Reload that tab and try again.', LABELS.length, ['Finance', '  Initech', '  Later', '  Receipts', 'Travel', '  Hotels']]);

report(b.errs);
await b.close();
