import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
// More bundles than the window holds: the panel's list scrolls and its footer
// stays at the bottom of the window. Live Gmail's row takes its height from
// its items, so a tall panel made the row (and the footer) run past the window
// (QA 2026-12-21).
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 330 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => localStorage.setItem('fake-row-auto', '1'));
await page.reload();
await page.waitForTimeout(2500);
const m = await page.evaluate(() => {
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const f = sr.querySelector('.foot').getBoundingClientRect();
  const l = sr.querySelector('.list');
  return { inner: innerHeight, foot: Math.round(f.bottom), list: [l.clientHeight, l.scrollHeight], bundles: sr.querySelectorAll('.bun').length, scrolled: Math.round(document.scrollingElement.scrollHeight) };
});
console.log(JSON.stringify(m));
if (m.list[1] <= m.list[0]) console.log('FAIL the fake has too few bundles to overflow this window');
if (m.foot > m.inner) console.log('FAIL the panel footer runs below the window');
if (m.scrolled > m.inner) console.log('FAIL the page grew taller than the window');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
