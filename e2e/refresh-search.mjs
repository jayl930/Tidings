// Refresh on Gmail's own search (not a bundle): Tidings reads the inbox pages
// under a copy of the list, and Gmail empties its search box and drops its
// search page's "Get a quick summary" for each page. Live 2026-12-19 the
// search went from the box and the summary from above the rows for about a
// second, the rows under an empty band. Both stay as they were now.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Gmail's search form (as in search-hint), its value following the address like Gmail's.
fixture = fixture.replace('<div class="top" style="display:flex;justify-content:flex-end;',
  '<div class="top" style="display:flex;justify-content:space-between;"><form id="qf" style="display:flex;align-items:center;gap:8px;font-family:sans-serif"><div style="width:420px;height:20px"><div style="position:relative"><input name="q" placeholder="Ask Gmail" value="" style="position:absolute;top:0;left:0;height:20px;font-size:16px;width:420px;border:0;padding:0;color:rgb(31, 31, 31)"></div></div></form></div><div style="display:flex;justify-content:flex-end;');
// Gmail's search page: a summary button above the rows, inside the list's own scroller.
fixture = fixture.replace('</body>', `<script>
const own = () => /^#search\\//.test(location.hash) && !/label%3A|in%3Ainbox/.test(location.hash);
const sync = () => {
  const q = document.querySelector('input[name=q]');
  if (q && document.activeElement !== q) q.value = own() ? decodeURIComponent(location.hash.slice(8)).replace(/\\+/g, ' ') : '';
  const t = document.querySelector('table.F');
  let s = document.querySelector('.fake-sum:not(#gb-snap *)');
  if (own() && !s) { s = document.createElement('div'); s.className = 'fake-sum'; s.style.cssText = 'height:56px;line-height:56px'; s.textContent = 'Get a quick summary'; t.before(s); }
  if (!own() && s) s.remove();
};
addEventListener('hashchange', sync); setTimeout(sync, 0);
</script></body>`);
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 700 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-page-size', '20'); localStorage.setItem('fake-inner-scroll', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => { location.hash = '#search/browsers'; });
await page.waitForTimeout(2500);
// Gmail's toolbar sits above the list's scroller, not in it (as in refresh-place).
await page.evaluate(() => { const b = document.querySelector('div[role=main] .G-Ni'); b.style.cssText = 'position:fixed;top:0;right:300px;z-index:99'; document.body.append(b); });
const look = () => page.evaluate(() => {
  const seen = (c) => { const r = c.getBoundingClientRect(); if (r.height <= 0) return false; let top = r.top, bottom = r.bottom; for (let e = c.parentElement; e; e = e.parentElement) { if (getComputedStyle(e).visibility === 'hidden') return false; if (getComputedStyle(e).overflowY === 'visible') continue; const b = e.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); } return bottom - top >= r.height - 1; };
  const q = document.querySelector('input[name=q]');
  const box = document.body.classList.contains('gb-q-keep') ? JSON.parse(getComputedStyle(q.parentElement, '::after').content) : q.value;
  const snap = document.getElementById('gb-snap');
  const sum = [...document.querySelectorAll('.fake-sum')].filter((s) => (snap ? snap.contains(s) : !s.closest('#gb-snap')) && seen(s)).map((s) => Math.round(s.getBoundingClientRect().top));
  const row = (snap ?? document).querySelector('tr.zA');
  return { box, sum: sum.join(','), row: row && seen(row) ? Math.round(row.getBoundingClientRect().top) : 'none', snap: !!snap };
});
const before = await look();
console.log('before', JSON.stringify(before), await page.evaluate(() => location.hash));
if (before.box !== 'browsers' || !before.sum) console.log('FAIL the search page should show its search and summary before Refresh');
await page.evaluate(() => { window.__look = []; });
await page.click('div[act="20"]');
const t0 = Date.now();
const frames = [];
while (Date.now() - t0 < 8000) {
  frames.push(await look());
  if (frames.length > 3 && !(await page.evaluate(() => document.body.classList.contains('gb-refreshing')))) break;
}
await page.waitForTimeout(1000);
frames.push(await look());
console.log('during', frames.length, 'samples, with the copy', frames.filter((f) => f.snap).length);
const off = frames.filter((f) => f.box !== before.box || f.sum !== before.sum || f.row !== before.row);
if (!frames.some((f) => f.snap)) console.log('FAIL Refresh should read the pages under a copy of the list');
if (off.length) console.log('FAIL the search page should look the same through Refresh: ' + off.slice(0, 4).map((f) => JSON.stringify(f)).join(' '));
console.log('after', JSON.stringify(frames.at(-1)), await page.evaluate(() => location.hash));
console.log('errors', JSON.stringify(errs));
await ctx.close();
