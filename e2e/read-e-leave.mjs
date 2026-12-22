// Reading in the right split: e, another bundle within ~0.1s, and back. The
// list had not been read again after the e, so the archived email still counted
// as in it: the copy showed it for seconds and the bundle was searched three
// times (2026-12-22, Q243).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-more-news': 20, 'fake-late-out': 600000, 'fake-route-delay': 1200, 'fake-nav-closes': 1, 'fake-keep-place': 1 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const bundle = (n) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => (b.title || b.getAttribute('aria-label') || b.textContent).includes(n)).click(), n);
await bundle('Newsletters');
await page.waitForTimeout(3000);
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1500);
const open = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent)?.querySelector('h2.hP')?.dataset.threadPermId?.split(':').pop() ?? null);
// Every frame: is that email's row to be seen? And how often Gmail is sent to a list.
await page.evaluate((id) => {
  window.__seen = 0; window.__gos = 0;
  addEventListener('hashchange', () => window.__gos++);
  const t0 = performance.now();
  const step = () => {
    const root = document.getElementById('gb-snap') ?? document;
    const r = [...root.querySelectorAll('tr.zA')].find((r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').endsWith(':' + id));
    if (window.__watch && r?.offsetParent && !('gbOut' in r.dataset)) window.__seen++;
    if (performance.now() - t0 < 12000) requestAnimationFrame(step);
  };
  step();
}, open);
await page.keyboard.press('e');
await page.waitForTimeout(100);
await bundle('Work');
await page.waitForTimeout(400);
await page.evaluate(() => { window.__watch = 1; });
await bundle('Newsletters');
await page.waitForTimeout(6000);
const r = await page.evaluate(() => ({ seen: window.__seen, gos: window.__gos, copy: !!document.getElementById('gb-snap'), rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent).length }));
console.log('open', open, JSON.stringify(r));
if (!open || !r.rows) console.log('FAIL no email open or no list: the test proves nothing');
if (r.seen) console.log(`FAIL the archived email is in the list again for ${r.seen} frames`);
if (r.gos > 3) console.log(`FAIL Gmail was sent to a list ${r.gos} times, not twice (and once for the next email)`);
if (r.copy) console.log('FAIL the copy is still up');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
