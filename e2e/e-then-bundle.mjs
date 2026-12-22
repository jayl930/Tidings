// Reading in the right split: e (or ↓), and another bundle before the next email
// is in the pane. The email just left stood there as a still copy, waiting for
// the next one, over the new bundle for 1.2s (live 2026-12-22, Q257).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(key) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(key + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 1700, 'fake-route-delay': 1700, 'fake-async-keys': 1 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => (b.title || b.getAttribute('aria-label') || b.textContent).includes(t)).click(), t);
  await bundle('Newsletters');
  await page.waitForTimeout(3500);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__up = 0;
    window.__still = 0;
    const f = () => { if (document.querySelector('#gb-pane-freeze, .gb-pane-freeze')) { window.__up++; if (window.__gone) window.__still++; } requestAnimationFrame(f); };
    f();
  });
  await page.keyboard.press(key);
  await page.waitForTimeout(40);
  await bundle('Work');
  await page.evaluate(() => (window.__gone = 1));
  await page.waitForTimeout(3500);
  const n = await page.evaluate(() => ({ up: window.__up, still: window.__still }));
  console.log(key, JSON.stringify(n));
  if (!n.up && key === 'e') console.log('FAIL no still copy after e at all: the test proves nothing');
  if (n.still > 2) console.log(`FAIL ${key}: the last email stood over the new bundle for ${n.still} frames`);
  await ctx.close();
}
await Promise.all(['e', 'ArrowDown'].map(run));
console.log('errors', JSON.stringify(errs));
process.exit(0);
