// Right split, an email open, then a click on another bundle, as live
// 2026-12-19 (Q57): Gmail takes its whole view out (the root we watched with
// it) and puts a new one in a few levels up, its list empty. That new list
// went unread for a frame, blank and without the header, before the bundle's
// snapshot. Once the new view is in, its rows and header show in that frame;
// before it is in (no view at all, ~50ms live, Q85) they show too.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const click = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n) || b.getAttribute('title')?.includes(n) || b.getAttribute('aria-label')?.includes(n)).click(), name);
// Gmail swaps its view once per page load (see fake-view-swap): a fresh load for each case.
const start = async (from, to) => {
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-view-swap', '1'); localStorage.setItem('fake-narrow-rows', '1'); localStorage.removeItem('fake-route-delay'); });
  await page.reload();
  await page.waitForTimeout(4500);
  // Gmail's toolbar, which the header sits on.
  await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
  for (const n of [from, to, from]) { await click(n); await page.waitForTimeout(3800); }
  await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
  await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    window.__frames = [];
    let flip = 0;
    new ResizeObserver(() => {
      const vis = (r) => { const b = r.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(r).visibility !== 'hidden'; };
      const mainIn = !!document.querySelector('div[role=main]:not(#gb-snap):not(#gb-snap-tb)');
      const rows = document.querySelectorAll('#gb-snap tr.zA').length + [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(vis).length;
      const email = [...document.querySelectorAll('div[role=main] h2.hP')].some(vis);
      const slot = document.querySelector('.gmail-bundles-header-slot');
      const header = !!slot && slot.offsetHeight > 0;
      // Where the copy's rows and the header stand: they move together (Q87).
      const sr = document.querySelector('#gb-snap tr.zA');
      const snapX = sr ? Math.round(sr.getBoundingClientRect().left) : null;
      const hdrX = header ? Math.round(slot.getBoundingClientRect().left) : null;
      const m = document.querySelector('div[role=main]:not(#gb-snap):not(#gb-snap-tb)');
      const mainX = m && m.offsetHeight ? Math.round(m.getBoundingClientRect().left) : null;
      // Row heights: the copy's rows as tall as Gmail's list's (Q90: two-line rows beside the email, then one-line).
      const realRow = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(vis);
      const snapH = sr ? Math.round(sr.getBoundingClientRect().height) : null;
      const realH = realRow && !email ? Math.round(realRow.getBoundingClientRect().height) : null;
      window.__frames.push({ t: Math.round(performance.now()), mainIn, rows, email, header, snapX, hdrX, mainX, snapH, realH, hash: location.hash.slice(-20) });
    }).observe(probe);
    const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
};
let fail = false;
for (const [from, to] of [['Newsletters', 'Receipts'], ['Receipts', 'Newsletters']]) {
  await start(from, to);
  // Open the first row's email with a click, then pick another bundle 0.7s later.
  await page.evaluate(() => document.querySelector('div[role=main] tr.zA .bog').click());
  await page.waitForTimeout(700);
  const t = await page.evaluate(() => performance.now());
  const open = await page.evaluate(() => !!document.querySelector('div[role=main] .Nu.S3 h2.hP'));
  if (!open) { fail = true; console.log('FAIL no email open before the click (test setup)'); }
  await click(to);
  await page.waitForTimeout(1500);
  const fs2 = await page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);
  // The frames with no view at all count too: Gmail took the old one out and
  // the new one is not in yet, ~50ms live (Q85), and the page was blank there.
  const blank = fs2.filter((f) => !f.email && !f.rows);
  const noHeader = fs2.filter((f) => !f.email && !f.header);
  const gap = fs2.filter((f) => !f.mainIn).length;
  if (!gap) { fail = true; console.log('FAIL no frame without a view (test setup)'); }
  const swaps = await page.evaluate(() => window.__swaps || 0);
  if (!swaps) { fail = true; console.log('FAIL Gmail never swapped its view (test setup)'); }
  console.log(`${from} email open, click ${to}: ${fs2.length} frames, list blank ${blank.length}, no header ${noHeader.length}, no view ${gap}`);
  if (blank.length) { fail = true; console.log('FAIL the list was blank', JSON.stringify(blank.slice(0, 3))); }
  if (noHeader.length) { fail = true; console.log('FAIL the header was gone', JSON.stringify(noHeader.slice(0, 3))); }
  const lastCopy = [...fs2].reverse().find((f) => f.snapH);
  const realAfter = fs2.slice(fs2.indexOf(lastCopy)).find((f) => f.realH && !f.snapH);
  console.log('  row height: copy', lastCopy?.snapH, 'Gmail', realAfter?.realH);
  if (!lastCopy || !realAfter) { fail = true; console.log('FAIL test setup: no copy then Gmail rows'); }
  else if (Math.abs(lastCopy.snapH - realAfter.realH) > 1) { fail = true; console.log('FAIL the copy\'s rows were not as tall as Gmail\'s list\'s'); }
  if (process.env.SVS_DUMP) console.log(JSON.stringify(fs2.filter((f, i) => i < 40).map((f) => [f.t - fs2[0].t, f.snapX, f.hdrX, f.mainX])));
  // The copy's rows keep their place beside the header in every frame, the
  // panel unfolding or not: they stood still while the header slid (Q87).
  const both = fs2.filter((f) => f.snapX !== null && f.hdrX !== null);
  const gaps = both.map((f) => f.snapX - f.hdrX);
  const off = both.filter((f, i) => Math.abs(gaps[i] - gaps[gaps.length - 1]) > 2);
  if (off.length) { fail = true; console.log('FAIL the copy and the header moved apart in', off.length, 'frames', JSON.stringify(off.slice(0, 3))); }
}
console.log('errors', errs);
await ctx.close();
