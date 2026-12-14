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
await page.waitForTimeout(2000);
const panel = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent).join(' '));
console.log('start', await panel());
// 1) e on a row in the list archives just that row
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.keyboard.press('e');
await page.waitForTimeout(1200);
console.log('after e: rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)), await panel());
// 2) Shift+E is gone (Jay 12-14): in the list it does nothing at all
const left = await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent));
await page.keyboard.press('Shift+E');
await page.waitForTimeout(1500);
const left2 = await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent));
console.log('after Shift+E in the list: rows', left2);
if (JSON.stringify(left) !== JSON.stringify(left2)) console.log('FAIL Shift+E in the list changed the rows');
// 3) from the panel: ← then e archives the highlighted bundle and moves on
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
const h0 = await page.evaluate(() => location.hash);
await page.keyboard.press('e');
await page.waitForTimeout(3500);
console.log('panel e: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel(), 'focus', await page.evaluate(() => document.activeElement.tagName));
if (await page.evaluate((h) => location.hash === h, h0)) console.log('FAIL e in the panel did not clear the bundle');
if (/Newsletters=/.test(await panel())) console.log('FAIL Newsletters still in the panel after e');
// 4) e again, still in the panel: the next bundle goes too
await page.keyboard.press('e');
await page.waitForTimeout(3500);
console.log('panel e again: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel(), 'focus', await page.evaluate(() => document.activeElement.tagName));
console.log('errors', errs);
await ctx.close();
