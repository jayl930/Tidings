// Back from a plain search to a bundle: the bundle's rows come back at once
// as a snapshot, and its header must be there in the same frame, not ~3 frames
// later over an empty band (QA 2026-12-13, measured 45ms live).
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
// Gmail's toolbar; like Gmail, it is out of view until the new list is drawn.
await page.evaluate(() => {
  const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t);
  // It comes back with the new list's rows, in the same task (a timer of its own raced the list's: one frame
  // could fall between them, CI 2026-12-18).
  addEventListener('hashchange', () => { const d = +localStorage.getItem('fake-route-delay') || 0; if (!d) return; t.style.display = 'none'; });
  new MutationObserver(() => { if (t.style.display === 'none' && document.querySelector('#tb tr.zA')) t.style.display = ''; }).observe(document.querySelector('[role=main]'), { childList: true, subtree: true });
});
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '600'));
await page.evaluate(() => { location.hash = '#search/browsers'; });
await page.waitForTimeout(1500);
const hdrBefore = await page.evaluate(() => getComputedStyle(document.querySelector('.gmail-bundles-header-slot')).display);
// Sample every frame before paint (rAF, then a ResizeObserver callback).
await page.evaluate(() => {
  window.__f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  // history.back() changes the hash a frame before its hashchange event: rows then are still the search's.
  let fired = false;
  addEventListener('hashchange', () => (fired = true), { capture: true, once: true });
  new ResizeObserver(() => {
    const h = document.querySelector('.gmail-bundles-header-slot');
    const snapRows = document.querySelectorAll('#gb-snap tr.zA').length;
    const realRows = [...document.querySelectorAll('div[role="main"]:not(#gb-snap) tr.zA')].filter(r => r.getBoundingClientRect().height > 0 && getComputedStyle(r).visibility !== 'hidden').length;
    window.__f.push({ fired, t: Math.round(performance.now() - t0), hdr: !!h && h.offsetHeight > 0, snapRows, realRows, hash: location.hash });
  }).observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 1500) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  history.back();
});
await page.waitForTimeout(1800);
const f = await page.evaluate(() => window.__f);
const bad = f.filter(x => (x.snapRows || x.realRows) && x.fired && x.hash.includes('newsletters') && !x.hdr);
const end = f[f.length - 1];
console.log('header on the search page', hdrBefore, 'frames', f.length, 'end', JSON.stringify(end));
console.log('frames with the bundle\'s rows but no header', JSON.stringify(bad.slice(0, 5)), bad.length);
if (hdrBefore !== 'none') console.log('FAIL header should be hidden on a plain search');
if (bad.length) console.log('FAIL rows showed without the bundle header');
if (!end?.hdr) console.log('FAIL header not back');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
