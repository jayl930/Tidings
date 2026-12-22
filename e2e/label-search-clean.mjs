// l, a few letters, Esc, and l again: the picker came up with the last search
// in its field and its few labels for ~0.2s, then the whole list (live
// 2026-12-22, Q247). Every frame of the second one is a clean picker.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '9'); localStorage.setItem('fake-label-menu', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
await page.keyboard.press('l');
await page.waitForTimeout(800);
await page.keyboard.type('rec', { delay: 40 });
await page.waitForTimeout(200);
await page.keyboard.press('Escape');
await page.waitForTimeout(1200);
await page.evaluate(() => {
  window.__f = [];
  const t0 = performance.now();
  // What is painted: read after everything else in the frame.
  const step = () => requestAnimationFrame(() => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      const i = document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('input');
      if (i) window.__f.push(i.value);
    };
    ch.port2.postMessage(0);
    if (performance.now() - t0 < 1500) step();
  });
  step();
});
await page.keyboard.press('l');
await page.waitForTimeout(1700);
const f = await page.evaluate(() => window.__f);
console.log('frames with the picker', f.length, 'with the last search', f.filter(Boolean).length);
if (!f.length) console.log('FAIL the picker did not come: the test proves nothing');
if (f.some(Boolean)) console.log('FAIL the last search shows in the new picker');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
