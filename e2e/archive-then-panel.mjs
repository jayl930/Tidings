import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
// e in the list, then ← at once: Gmail focuses its next row when the archived
// one leaves (~150ms on), after the panel took focus. The next ↓ must still
// move in the panel, not in Gmail's list (QA 2026-12-21).
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => localStorage.setItem('fake-archive-row-focus', '1'));
await page.reload();
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
const h0 = await page.evaluate(() => location.hash);
await page.keyboard.press('e');
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(700);
const focus = await page.evaluate(() => document.activeElement.tagName);
const cur0 = await page.evaluate(() => document.querySelector('tr.zA.btb')?.querySelector('.bog')?.textContent);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(1500);
const h1 = await page.evaluate(() => location.hash);
const cur1 = await page.evaluate(() => document.querySelector('tr.zA.btb')?.querySelector('.bog')?.textContent);
console.log('focus after e + ←', focus, '| hash', decodeURIComponent(h0), '→', decodeURIComponent(h1), '| list cursor', cur0, '→', cur1);
if (focus !== 'GMAIL-BUNDLES-PANEL') console.log('FAIL focus left the panel after e + ←');
if (h1 === h0) console.log('FAIL ↓ after e + ← did not move to the next bundle');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
