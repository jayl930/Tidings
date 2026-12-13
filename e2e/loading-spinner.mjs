// Gmail shows its own loading spinner (div.sq > ... .GOJTSe) in the middle of
// the list when a search is slow. While our snapshot stands in for the list it
// must not show over it (QA 2026-12-13: it spun under the rows after quick clicks).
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
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await page.evaluate(() => { const sq = document.createElement('div'); sq.className = 'sq'; sq.innerHTML = '<div class="sr"><div class="sg GOJTSe">o</div></div>'; document.querySelector('[role=main]').parentElement.append(sq); });
await click('Newsletters'); await page.waitForTimeout(3800);
await click('Work'); await page.waitForTimeout(3800);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '1500'));
await click('Newsletters');
await page.waitForTimeout(200);
const during = await page.evaluate(() => ({ snap: !!document.getElementById('gb-snap'), spinner: getComputedStyle(document.querySelector('.sq')).visibility }));
await page.waitForTimeout(2500);
const after = await page.evaluate(() => ({ snap: !!document.getElementById('gb-snap'), spinner: getComputedStyle(document.querySelector('.sq')).visibility }));
console.log('during', JSON.stringify(during), 'after', JSON.stringify(after));
if (!during.snap) console.log('FAIL no snapshot during the switch (test setup)');
if (during.spinner !== 'hidden') console.log("FAIL Gmail's loading spinner showed over the snapshot");
if (after.spinner !== 'visible') console.log("FAIL Gmail's loading spinner stayed hidden after the switch");
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
