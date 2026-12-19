// A conversation archived somewhere else (the phone, another Gmail tab)
// leaves the inbox. After Gmail's Refresh the panel kept it: it said
// "Counting 141 of 142 inbox emails. Refresh to count all." and "in 142"
// while Gmail's own inbox said 141 (live 2026-12-19, Q64).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-page-size', '4'));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const foot = () => page.evaluate(() => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return (sr.querySelector('.sum')?.textContent ?? '') + ' | ' + (sr.querySelector('.coverage')?.textContent ?? 'no coverage'); });
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? s.match(/(\d+) in inbox/)?.[1] ?? NaN);
// Every page read once: 6 conversations, 4 a page.
await page.evaluate(() => { location.hash = '#inbox/p2'; });
await page.waitForTimeout(1500);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(1500);
const start = await foot();
// TLDR (page 1) is archived on the phone: Gmail's inbox no longer has it.
await page.evaluate(() => { data[1][5] = 1; });
await page.click('div[act="20"]');
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2000);
const refreshed = await foot();
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const bundle = await foot();
console.log('start', start, '/ after Refresh', refreshed, '/ in a bundle', bundle);
if (total(start) !== 6) console.log(`FAIL the inbox holds 6 at the start, the panel says ${total(start)}`);
for (const [n, s] of [['after Refresh', refreshed], ['in a bundle', bundle]]) {
  if (total(s) !== 5) console.log(`FAIL ${n}: the inbox holds 5, the panel says ${total(s)}`);
  if (!s.includes('no coverage')) console.log(`FAIL ${n}: the panel says it counted only part of the inbox`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
