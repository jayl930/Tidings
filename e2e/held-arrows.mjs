// ↓ pressed many times right after a click on a bundle, while its list is
// still our copy (snapshot): the copy's cursor moved with every press, but
// only the first 8 presses were kept for Gmail's list. When the list came in
// the cursor jumped back up (live 2026-12-19, Q67: 12 presses, cursor on row
// 7). Every arrow press reaches Gmail's list (the fake counts the j keys).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => localStorage.setItem('fake-more-news', '20'));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
const bun = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
await bun('Newsletters');
await page.waitForTimeout(2500);
await bun('Work');
await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem('fake-route-keep', '500'));
await bun('Newsletters');
let snap = false;
for (let i = 0; i < 60 && !snap; i++) {
  await page.waitForTimeout(20);
  snap = await page.evaluate(() => !!document.querySelector('#gb-snap tr.zA'));
}
if (!snap) console.log('FAIL no snapshot to press on');
await page.evaluate(() => document.activeElement?.blur());
const N = +(process.env.N || 12);
for (let i = 0; i < N; i++) await page.keyboard.press('ArrowDown');
const onCopy = await page.evaluate(() => [...document.querySelectorAll('#gb-snap tr.zA')].findIndex(r => r.classList.contains('btb')));
await page.waitForTimeout(2500);
const sent = await page.evaluate(() => (window.__keys || []).filter((k) => k.startsWith('j:')).length);
console.log('snapshot up', snap, '| cursor on the copy', onCopy, '| j sent to Gmail', sent);
if (onCopy !== N) console.log(`FAIL the copy's cursor should be on row ${N}, it is on ${onCopy}`);
if (sent !== N) console.log(`FAIL ${N} presses of ↓ should reach Gmail as ${N} j, it got ${sent}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
