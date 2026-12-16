// The bundles keep their order while the user works (Jay 2026-12-16): reading
// mail changes the unread counts, and the panel used to sort again each time
// the user went to another bundle, so a bundle jumped up or down the list.
// Only a refresh the user asks for (Gmail's refresh button) sorts again.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
const order = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun[data-key^="label:"] .name')].map((n) => n.textContent.trim()).join(' > '));
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.querySelector('.name')?.textContent.trim() === name).click(), name);
await page.mouse.move(900, 700);
const start = await order();
console.log('start', start);
if (start.indexOf('Newsletters') > start.indexOf('Work')) console.log('SETUP Newsletters (2 unread) should start above Work (1 unread)');

// The user reads both Newsletters mails and a Work mail comes in unread: live, Work would go first.
await page.evaluate(() => { data[0][3] = 0; data[1][3] = 0; data[3][3] = 1; });
const steps = ['Newsletters', 'Work', 'Receipts', 'Inbox', 'Work', 'Newsletters'];
for (const s of steps) {
  if (s === 'Inbox') await page.evaluate(() => { location.hash = '#inbox'; });
  else await click(s);
  await page.waitForTimeout(1500);
  await page.mouse.move(900, 700 - steps.indexOf(s));
  await page.waitForTimeout(500);
  const o = await order();
  console.log('after', s, o);
  if (o !== start) console.log(`FAIL the order changed while the user went to ${s}`);
}

// A refresh the user asked for sorts them again.
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(1500);
await page.click('div[act="20"]');
await page.waitForTimeout(9000);
await page.mouse.move(900, 600);
await page.waitForTimeout(800);
const after = await order();
console.log('after refresh', after);
if (after.indexOf('Work') > after.indexOf('Newsletters')) console.log('FAIL Gmail refresh did not sort the bundles again');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
