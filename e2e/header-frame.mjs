// The header is parked (held in place) while Gmail swaps the list's container.
// Gmail can show the new container, toolbar and all, by a change the page
// watcher doesn't observe: the header must still go back onto the toolbar in
// that same frame, or the toolbar draws under it (QA 2026-12-13, one frame
// live on 1.0.152). Here the container is hidden and shown by a body class.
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
await page.evaluate(() => {
  const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t);
  const st = document.createElement('style'); st.textContent = 'body.fake-swap div[role=main]:not(#gb-snap):not(#gb-snap-tb){display:none}'; document.head.append(st);
});
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
const open = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await open('Newsletters');
await page.waitForTimeout(1500);
await open('Receipts');
await page.waitForTimeout(1500);
await page.evaluate(() => {
  localStorage.setItem('fake-route-delay', '400');
  // Like Gmail: the old container goes at once; the new one shows, in a frame, after the list is drawn.
  addEventListener('hashchange', () => {
    document.body.classList.add('fake-swap');
    setTimeout(() => requestAnimationFrame(() => document.body.classList.remove('fake-swap')), 440);
  });
});
const f = await page.evaluate(() => new Promise((done) => {
  const out = [];
  window.__hashes = [];
  addEventListener('hashchange', () => window.__hashes.push(location.hash));
  [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click();
  // The sampler's observer is made once the header has parked, so it runs after the extension's
  // own (observers run in the order they were made): what it sees is what is painted.
  setTimeout(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const h = document.querySelector('.gmail-bundles-header-slot');
    const bar = [...document.querySelectorAll('div[role="main"] .G-atb')].find((b) => b.offsetParent && !b.closest('#gb-snap-tb') && getComputedStyle(b).visibility !== 'hidden');
    out.push({ t: Math.round(performance.now() - t0), parked: h?.parentElement?.className === 'gmail-bundles-header-parking', bar: !!bar, onBar: !!bar && h?.nextElementSibling === bar });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 1500) requestAnimationFrame(loop); else { ro.disconnect(); done(out); } };
  requestAnimationFrame(loop);
  }, 60);
}));
console.log('hashes', JSON.stringify(await page.evaluate(() => window.__hashes)));
const parked = f.filter((x) => x.parked);
const bad = f.filter((x) => x.parked && x.bar);
console.log('frames', f.length, 'parked frames', parked.length, 'toolbar shown under the parked header', bad.length, JSON.stringify(bad.slice(0, 3)), 'end', JSON.stringify(f[f.length - 1]));
if (!parked.length) console.log('FAIL the header never parked: the test did not set up the swap');
if (bad.length) console.log(`FAIL the toolbar showed under the parked header for ${bad.length} frame(s)`);
if (!f[f.length - 1].onBar) console.log('FAIL header not back on the toolbar');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
