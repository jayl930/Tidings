// Refresh in a bundle longer than 50 rows, the cursor far down (row 60):
// the copy shown while the inbox is read held only the first 50 rows, so the
// rows below them were blank for all of Refresh (live 2026-12-21, Q114: Null
// 54 rows scrolled to its bottom). Same checks as refresh-place.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 700 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '64'); localStorage.setItem('fake-page-size', '100'); localStorage.setItem('fake-jk-frames', '1'); localStorage.setItem('fake-inner-scroll', '420'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
await page.evaluate(() => document.activeElement?.blur());
for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown');
// Gmail keeps its cursor row in view: the list is scrolled down to it.
await page.waitForTimeout(500);
await page.evaluate(() => { const r = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); r?.scrollIntoView({ block: 'center' }); });
await page.waitForTimeout(500);
const place = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const i = rows.findIndex(r => r.classList.contains('btb'));
  let e = rows[0]?.parentElement; while (e && e !== document.body && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)) e = e.parentElement;
  return { nu: Math.round(document.querySelector('.Nu')?.getBoundingClientRect().top), tb: Math.round(document.querySelector('table.F')?.getBoundingClientRect().top), cur: i, name: rows[i]?.querySelector('[name]')?.getAttribute('name') ?? null, top: e && e !== document.body ? e.scrollTop : 0, hash: location.hash, y: Math.round(rows[i]?.getBoundingClientRect().top ?? -1) };
});
// Gmail's toolbar sits above the list's scroller, not in it (the fake's is inside: a click there would scroll it to the top).
await page.evaluate(() => { const b = document.querySelector('div[role=main] .G-Ni'); b.style.cssText = 'position:fixed;top:0;right:300px;z-index:99'; document.body.append(b); });
const before = await place();
// Gmail scrolls the list after its cursor once more, a moment after the copy is gone (live 2026-12-22, Q177: 320px off).
await page.evaluate(() => {
  let was = false;
  const f = () => {
    const on = !!document.getElementById('gb-snap');
    if (was && !on && !/#inbox/.test(location.hash)) return void setTimeout(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb')?.scrollIntoView({ block: 'end' }), 150);
    was = on;
    requestAnimationFrame(f);
  };
  f();
});
await page.click('div[act="20"]');
// Each frame: the list's scroll, and where the cursor row the user sees stands (the copy's while it is up), and that it is not cut away.
await page.evaluate(() => { window.__tr = []; window.__cy = []; const t0 = performance.now(); const sc = document.querySelector('div[role=main] .Nu') || document.querySelector('.col');
  // Hidden: the row is cut away by a box around it (a copy moved out of its own clipping box paints blank).
  const seen = (c) => { const r = c.getBoundingClientRect(); let top = r.top, bottom = r.bottom; for (let e = c.parentElement; e; e = e.parentElement) { if (getComputedStyle(e).overflowY === 'visible') continue; const b = e.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); } return bottom - top >= r.height - 1; };
  const f = () => { const snap = document.getElementById('gb-snap'); const c = snap ? snap.querySelector('tr.zA.btb') : document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); window.__cy.push(Math.round(performance.now() - t0) + ':' + (c ? Math.round(c.getBoundingClientRect().top) + (seen(c) ? '' : 'H') : 'none') + (snap ? 'S' : '')); window.__tr.push(Math.round(performance.now() - t0) + ':' + sc.scrollTop + (document.body.classList.contains('gb-refreshing') ? 'R' : '') + (snap ? 'S' : '')); if (performance.now() - t0 < 6000) requestAnimationFrame(f); }; f(); });
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const after = await place();
console.log('before', JSON.stringify(before), '/ after Refresh', JSON.stringify(after));
const tr = await page.evaluate(() => window.__tr);
const bare = tr.filter((x) => !/[RS]$/.test(x) && +x.split(':')[1] < before.top - 2);
if (bare.length) console.log('FAIL the list showed at the top for a moment after Refresh: ' + bare.slice(0, 5).join(' '));
const cy = await page.evaluate(() => window.__cy);
const off = cy.filter((x) => x.split(':')[1].replace('S', '') !== String(before.y));
if (off.length) console.log(`FAIL the cursor row should stay where it stood (${before.y}px) through Refresh: ` + off.slice(0, 6).join(' '));
if (before.top < 100) console.log('FAIL the list should be scrolled down before Refresh');
if (after.hash !== before.hash) console.log('FAIL Refresh did not come back to the bundle');
if (after.name !== before.name) console.log(`FAIL the cursor should stay on ${before.name}, it is on ${after.name}`);
if (Math.abs(after.top - before.top) > 2) console.log(`FAIL the list should stay scrolled at ${before.top}, it is at ${after.top}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
