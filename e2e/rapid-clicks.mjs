// Bundle clicks in a row (QA 2026-12-13). Gmail runs every search it is sent,
// one after another, so five quick clicks made the last bundle's mail arrive
// seconds late. While Gmail is loading a list, a click shows its bundle at
// once (snapshot, header, panel) and Gmail is sent there only when the list
// it is loading is in. Checks: Gmail gets at most the first and the last
// search, the header and panel never show a bundle passed through, and the
// last bundle's own rows end up on screen.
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
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
// Visit each bundle once so each has a snapshot.
for (const n of ['Newsletters', 'Work', 'Receipts']) { await click(n); await page.waitForTimeout(3800); }
await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
await page.evaluate(() => {
  window.__hashes = [];
  addEventListener('hashchange', () => window.__hashes.push(decodeURIComponent(location.hash)));
  window.__seen = [];
  const tick = () => {
    const hdr = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '';
    const act = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun[aria-selected="true"]')?.textContent?.trim() ?? '';
    window.__seen.push(hdr + '|' + act);
    if (!window.__stop) requestAnimationFrame(tick);
  };
  tick();
});
const t0 = Date.now();
for (const n of ['Newsletters', 'Work', 'Receipts', 'Work', 'Newsletters']) { await page.evaluate(() => (window.__last = window.__seen.length)); await click(n); await page.waitForTimeout(60); }
// The last pick's own rows: Stratechery and TLDR.
await page.waitForFunction(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && getComputedStyle(r).visibility !== 'hidden'); return !document.getElementById('gb-snap') && rows.length === 2 && rows.every((r) => /Stratechery|TLDR/.test(r.textContent)); }, null, { timeout: 8000 }).catch(() => console.log('FAIL the last bundle\'s rows never showed'));
const ms = Date.now() - t0;
const r = await page.evaluate(() => { window.__stop = true; return { hashes: window.__hashes, seen: window.__seen, last: window.__last }; });
// From the frame after the last click (a click repaints by the next frame).
const tail = r.seen.slice(r.last + 2);
console.log('searches sent', r.hashes.length, JSON.stringify(r.hashes.map((h) => h.slice(-14))), 'rows after', ms, 'ms');
console.log('header|panel after the last click', JSON.stringify([...new Set(tail)]));
if (r.hashes.length > 2) console.log('FAIL Gmail was sent every click');
if (!/newsletters/i.test(r.hashes.at(-1) ?? '')) console.log('FAIL Gmail did not end on the last bundle');
if (new Set(tail.map((s) => s.split('|')[0])).size > 1) console.log('FAIL the header showed another bundle after the last click');
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
