// Gmail's theme colours are custom properties set on containers inside the
// page (--gm3-sys-color-*), not on the body. Our copies hang off the body:
// in a dark theme the toolbar copy's "Showing most recent" pill drew in the
// light fallback (#f0f4f9) for every bundle switch (live 2026-12-20). The
// copies must take the values the real toolbar inherits.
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
const DARK = 'rgb(30, 31, 32)';
await page.evaluate((DARK) => {
  const main = document.querySelector('[role=main]');
  main.parentElement.style.setProperty('--gm3-sys-color-surface-container', DARK);
  const t = document.createElement('div');
  t.className = 'G-atb'; t.setAttribute('gh', 'tm'); t.style.height = '40px';
  t.innerHTML = '<div class="Cr aqJ" style="float:right"><button class="fake-pill" style="background-color:var(--gm3-sys-color-surface-container,#f0f4f9);height:28px;width:150px">Showing most recent</button></div>';
  main.prepend(t);
}, DARK);
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
const open = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await open('Newsletters');
await page.waitForTimeout(1500);
await open('Receipts');
await page.waitForTimeout(1500);
const real = await page.evaluate(() => getComputedStyle([...document.querySelectorAll('.fake-pill')].find((p) => !p.closest('#gb-snap-tb'))).backgroundColor);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '400'));
const seen = await page.evaluate(() => new Promise((done) => {
  const out = new Set();
  const t0 = performance.now();
  const iv = setInterval(() => {
    const p = document.querySelector('#gb-snap-tb .fake-pill');
    if (p) out.add(getComputedStyle(p).backgroundColor);
    if (performance.now() - t0 > 1200) { clearInterval(iv); done([...out]); }
  }, 4);
  [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click();
}));
console.log('real pill', real, 'copy pill', JSON.stringify(seen));
if (real !== DARK) console.log('FAIL the test did not set up the theme colour');
if (!seen.length) console.log('FAIL no toolbar copy went up during the switch');
if (seen.some((c) => c !== DARK)) console.log(`FAIL the toolbar copy drew Gmail's pill in another colour (${seen})`);
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
