// l and a label's name typed at once, while the picker can't be up yet (the
// cursor on its way after an arrow or e, the last picker still closing): the
// letters went to the list as shortcuts, the e of "rec" archived the email
// (2026-12-22, Q189). They are the picker's.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
/** before: keys (or waits, ms) up to the l; then `type` at once. */
async function run(name, { before, type = ['r', 'e', 'c', 'Enter'], gone = '', labelled }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => {
    localStorage.setItem('fake-more-news', '16');
    localStorage.setItem('fake-label-menu', '1');
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(5000);
  await page.mouse.click(...(await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; })));
  await page.waitForTimeout(2500);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(400);
  const state = () => page.evaluate(() => ({ gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean).join(), rec: data.map((d, i) => (d[2].includes('Receipts') ? 1000 + i : 0)).filter(Boolean) }));
  const was = await state();
  for (const k of [...before, 'l', ...type]) typeof k === 'number' ? await page.waitForTimeout(k) : await page.keyboard.press(k);
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  const now = await state();
  const got = { gone: now.gone, labelled: now.rec.filter((x) => !was.rec.includes(x)).join() };
  console.log(name, JSON.stringify(got));
  if (got.gone !== gone) console.log(`FAIL ${name}: archived should be "${gone}", is "${got.gone}"`);
  if (got.labelled !== labelled) console.log(`FAIL ${name}: labelled should be "${labelled}", is "${got.labelled}"`);
  if (await page.evaluate(() => !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('input'))) console.log(`FAIL ${name}: the picker is still open`);
  await ctx.close();
}
// ↑ on the first row: Gmail's cursor stays, and l waits ~150ms to see that.
await Promise.all([
  run('up l rec', { before: ['ArrowUp'], labelled: '1000' }),
  run('up l Escape', { before: ['ArrowUp'], type: ['Escape'], labelled: '' }),
]);
await Promise.all([
  run('e l rec', { before: ['e'], gone: '1000', labelled: '1001' }),
  // The picker closing after Esc, its change still on its way: Updates on, then Receipts on the same email.
  run('l rec, Esc, l rec', { before: ['l', 500, 'n', 'e', 'w', 100, 'Escape'], labelled: '1000' }),
]);
// Picked and Esc before the picker is up: the pick was dropped with the l
// (Q229). A key after that is for the list, once the label is on.
await Promise.all([
  run('up l rec Enter Esc', { before: ['ArrowUp'], type: ['r', 'e', 'c', 'Enter', 'Escape'], labelled: '1000' }),
  run('up l rec Enter Esc e', { before: ['ArrowUp'], type: ['r', 'e', 'c', 'Enter', 'Escape', 'e'], gone: '1000', labelled: '1000' }),
]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
