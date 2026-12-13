// Gmail takes its main area out of the page for a frame or two when it swaps
// the list's container (every bundle switch). The panel must keep its place
// in Gmail's row then: it used to take our list snapshot (also role=main) for
// Gmail's, find no row, and jump to an overlay for up to 1.5s (QA 2026-12-13).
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
await page.waitForTimeout(2000);
const open = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await open('Newsletters');
await page.waitForTimeout(3800);
await open('Work');
await page.waitForTimeout(3800);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '2500'));
const before = await page.evaluate(() => { const h = document.querySelector('.gmail-bundles-slot'); return { left: Math.round(h.getBoundingClientRect().left), parent: h.parentElement.tagName }; });
await open('Newsletters');
await page.waitForTimeout(100);
// Gmail's main area leaves the page while the snapshot is up, for longer than the panel's 1.5s placement check.
const res = await page.evaluate(async () => {
  const main = document.querySelector('[role=main]:not(#gb-snap):not(#gb-snap-tb)');
  const snap = !!document.getElementById('gb-snap');
  const spot = main.parentElement, next = main.nextSibling;
  main.remove();
  const h = document.querySelector('.gmail-bundles-slot');
  const seen = [];
  const t0 = performance.now();
  await new Promise((done) => {
    const tick = () => {
      seen.push((h.style.position === 'fixed' ? 'fixed' : 'row') + ':' + Math.round(h.getBoundingClientRect().left) + ':' + (document.body.classList.contains('gb-skin') ? 'skin' : 'noskin'));
      if (performance.now() - t0 < 1700) requestAnimationFrame(tick); else done();
    };
    tick();
  });
  spot.insertBefore(main, next);
  return { snap, states: [...new Set(seen)] };
});
console.log('before', JSON.stringify(before), 'during', JSON.stringify(res));
if (!res.snap) console.log('FAIL no snapshot during the switch (test setup)');
if (res.states.some((s) => !s.startsWith('row:' + before.left) || s.endsWith('noskin'))) console.log('FAIL the panel left its place while Gmail swapped the list');
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
