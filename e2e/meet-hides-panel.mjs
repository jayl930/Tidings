// Meet in Gmail's rail: Gmail shows no mail navigation there, but our panel
// stayed beside Meet's own column (live 2026-12-21). It must go while Meet
// shows, and come back with the mail.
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
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const shown = () => page.evaluate(() => {
  const h = document.querySelector('gmail-bundles-panel');
  const b = h?.getBoundingClientRect();
  return !!h && b.width > 0 && b.right > 0 && getComputedStyle(h.parentElement).display !== 'none';
});
const before = await shown();
await page.evaluate(() => { location.hash = '#calls'; });
await page.waitForTimeout(400);
const meetSoon = await shown();
await page.waitForTimeout(2000);
const meetLater = await shown();
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(1500);
const back = await shown();
console.log('panel shown: in a bundle', before, '| Meet 0.4s', meetSoon, '| Meet 2.4s', meetLater, '| back in Mail', back);
if (!before) console.log('FAIL the panel was not there to begin with');
if (meetSoon || meetLater) console.log('FAIL the panel stayed beside Meet');
if (!back) console.log('FAIL the panel did not come back with the mail');
console.log('errors', JSON.stringify(errs));
await ctx.close();
