// e, e, then z, Gmail keeping archived rows in its list a while: z put both rows
// back in it, and the panel's count of the bundle went up by two, then down by
// one ~2s later (2026-12-22, Q260).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 600000, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
// Every number the panel shows for the bundle.
await page.evaluate(() => {
  window.__counts = [];
  const f = () => {
    const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters'));
    const n = +(b?.textContent.match(/\d+/g) ?? []).pop();
    if (window.__counts.at(-1) !== n) window.__counts.push(n);
    requestAnimationFrame(f);
  };
  f();
});
await page.keyboard.press('e');
await page.waitForTimeout(900);
await page.keyboard.press('e');
await page.waitForTimeout(1200);
await page.keyboard.press('z');
await page.waitForTimeout(4500);
const counts = await page.evaluate(() => window.__counts);
const n = counts[0], want = [n, n - 1, n - 2, n - 1];
console.log(JSON.stringify(counts));
if (JSON.stringify(counts) !== JSON.stringify(want)) console.log(`FAIL the panel counted ${counts}, not ${want}`);
console.log('errors', JSON.stringify(errs));
process.exit(0);
