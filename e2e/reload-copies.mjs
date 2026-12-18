// After a reload on a bundle or Home (not the bare inbox) Gmail never draws
// the inbox, so no bundle had a copy of its rows: each bundle's first visit
// was blank 0.9-1.3s (live, QA Q14 2026-12-18). Copies of the inbox's rows
// are saved on this computer (Jay's pick A) and shown at once after a reload.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === name).click(), name);
const sampler = () => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const vis = (r) => { const b = r.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(r).visibility !== 'hidden'; };
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')].filter(vis);
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(vis);
    window.__frames.push({ t: Math.round(performance.now()), snap: snap.length, real: real.length, hash: location.hash, names: snap.map((r) => r.querySelector('[name]')?.getAttribute('name')).join('|') });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
let fail = false;
const now = () => page.evaluate(() => performance.now());
const framesSince = (t) => page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);

// A first load on the inbox: its rows are copied, and saved a few seconds later.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await click('Receipts');
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelector("gmail-bundles-panel").shadowRoot.querySelectorAll(".bun")][0].click());
await page.waitForTimeout(6500);
// Reload on Home's search (Gmail keeps the hash): the inbox is never drawn.
const hash = await page.evaluate(() => location.hash);
console.log('reload on', decodeURIComponent(hash));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
await sampler();
for (const name of ['Work', 'Newsletters']) {
  const t = await now();
  await click(name);
  await page.waitForTimeout(1500);
  const fs = await framesSince(t);
  const blank = fs.filter((f) => !f.snap && !f.real);
  console.log(`first visit to ${name} after the reload: ${fs.length} frames, ${blank.length} blank, snapshot in ${fs.filter((f) => f.snap).length}`, fs.find((f) => f.snap)?.names ?? '');
  if (blank.length > 1) { fail = true; console.log(`FAIL ${name}: blank list on its first visit after a reload`, JSON.stringify(blank.slice(0, 2))); }
}
if (errs.length) { fail = true; console.log('FAIL page errors', errs); }
console.log(fail ? 'FAIL' : 'PASS');
await ctx.close();
process.exit(fail ? 1 : 0);
