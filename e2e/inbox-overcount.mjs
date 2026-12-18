// Gmail's pager "of N" is an estimate: live 2026-12-18 it said "1–100 of 187"
// while its last page was "101–140 of 187", and minutes later "1–100 of 137"
// with "101–140 of 140". The panel took it as the total and kept saying
// "Counting 140 of 187 inbox emails. Refresh to count all." right after a
// Refresh had read every page. Once the last page is read the panel counts
// the inbox itself, also when page 1 says the same "of N" again.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
// 6 inbox conversations, 4 a page; Gmail says 3 more, then 1 fewer.
for (const extra of [3, -1]) {
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript((x) => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('fake-total-extra', String(x)); }, extra);
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const foot = () => page.evaluate(() => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return (sr.querySelector('.sum')?.textContent ?? '') + ' | ' + (sr.querySelector('.coverage')?.textContent ?? 'no coverage'); });
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3000);
await page.click('div[act="20"]');
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const refreshed = await foot();
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(2500);
const inbox = await foot();
console.log(`Gmail says ${6 + extra}: after Refresh`, refreshed, '/ inbox page 1 again', inbox);
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? s.match(/(\d+) in inbox/)?.[1] ?? NaN);
if (!refreshed.includes('no coverage')) console.log('FAIL after a Refresh read every page the panel still says it counted only part of the inbox');
if (total(refreshed) !== 6) console.log(`FAIL the inbox holds 6, the panel says ${total(refreshed)}`);
if (!inbox.includes('no coverage') || total(inbox) !== 6) console.log('FAIL inbox page 1 put Gmail\'s estimate back as the total');
console.log('errors', JSON.stringify(errs));
await ctx.close();
}
