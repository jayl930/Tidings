// Back from Gmail's own search to a bundle: the copy of the bundle's rows must
// sit where the real rows will. Gmail's search page puts its list lower (2px
// live); a copy placed from there jumped up when the real rows came (QA 2026-12-13).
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
await page.evaluate(() => { localStorage.setItem('fake-search-chips', '6'); localStorage.setItem('fake-route-delay', '400'); });
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2000);
const firstTop = () => page.evaluate(() => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent); return r && Math.round(r.getBoundingClientRect().top); });
const bundleTop = await firstTop();
await page.evaluate(() => { location.hash = '#search/browsers'; });
await page.waitForTimeout(2000);
const searchTop = await firstTop();
// Pre-paint sampler: the top of the first row on screen, copy or real.
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; const t0 = performance.now(); let f = 0;
  new ResizeObserver(() => {
    const snap = document.querySelector('#gb-snap tr.zA');
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent);
    const r = snap || real;
    window.__s.push([Math.round(performance.now() - t0), snap ? 'copy' : real ? 'real' : '-', r ? Math.round(r.getBoundingClientRect().top) : null]);
  }).observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 1500) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  history.back();
});
await page.waitForTimeout(1800);
const s = await page.evaluate(() => window.__s);
const tops = [...new Set(s.filter(x => x[2] !== null).map(x => x[1] + '@' + x[2]))];
console.log('bundle row top', bundleTop, 'search row top', searchTop, 'back:', tops.join(' '));
if (searchTop === bundleTop) console.log('FAIL fixture: the search page should put its list lower');
if (!s.some(x => x[1] === 'copy')) console.log('FAIL no copy of the rows on the way back');
const from = s.findIndex(x => x[1] === 'copy');
const bad = s.slice(Math.max(0, from)).filter(x => x[2] !== null && x[2] !== bundleTop);
if (bad.length) console.log('FAIL rows shown away from their place:', JSON.stringify(bad.slice(0, 3)));
console.log('errors', errs);
await ctx.close();
