// A conversation added to a bundle by subject (its newest email lacks the
// label) that then leaves the inbox elsewhere: the bundle stops searching by
// subject and stops counting it (live 12-17: 2.ko_biz kept a subject search
// for an archived conversation, Gmail marked "Re" in every row, count 30 vs 29).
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
await page.waitForTimeout(4500);
const bun = (name) => page.evaluate((n) => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)); return b ? b.querySelector('.c')?.textContent ?? '' : null; }, name);
const click = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
await click('Work');
await page.waitForTimeout(4000);
const h1 = await hash();
console.log('Work hash', h1, 'count', await bun('Work'));
if (!/subject:/.test(h1)) console.log('FAIL the missed conversation was not added by subject (test setup)');
// Archived on the phone: gone from Gmail's inbox and searches, still in our inbox copy.
await page.evaluate(() => { data.find(d => d[1] === '3 issues')[5] = 1; });
await click('Newsletters');
await page.waitForTimeout(2500);
await click('Work');
await page.waitForTimeout(4500);
const h2 = await hash();
const rows = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('.bog').textContent));
const c2 = await bun('Work');
console.log('after: hash', h2, 'rows', rows, 'count', c2);
if (/subject:/.test(h2)) console.log('FAIL the bundle still searches by subject for a conversation that left the inbox');
if (c2 !== String(rows.length)) console.log('FAIL the panel counts', c2, 'but the list shows', rows.length);
// Again: it must not come back and re-search.
await click('Newsletters');
await page.waitForTimeout(2500);
await click('Work');
await page.waitForTimeout(4500);
const h3 = await hash();
console.log('again: hash', h3);
if (/subject:/.test(h3)) console.log('FAIL the subject search came back');
console.log('errors', errs);
await ctx.close();
