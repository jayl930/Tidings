// e on a row (and l taking off the bundle's label, the same motion): the row
// fades and the rows below close up as ONE motion. They used to wait for the
// fade to end and then glide, a still frame between: read as two steps
// ("tick tick", Jay 2026-12-21). The row below starts moving while the
// leaving row still shows, never stops on the way, and ends one row up.
// Ticked rows going out together move the same way.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
// One row (cursor, e) and two ticked rows (Gmail's own e on a selection).
// busy: Gmail keeps the page busy ~0.12s right after e (live 2026-12-21): the rows still start with the fade.
for (const mode of ['one', 'ticked', 'busy']) {
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '4'); localStorage.setItem('fake-archive-delay', '850'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
// Gmail's cursor on the 2nd row.
await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
await page.keyboard.press('j');
await page.waitForTimeout(400);
if (mode === 'ticked') {
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    for (const r of rows.slice(1, 3)) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
  });
  await page.waitForTimeout(300);
}
// Per frame: the last row going out (the ones we mark), and the row under it.
await page.evaluate(() => {
  window.__s = []; const t0 = performance.now();
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const top0 = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
  let o = null, b = null, gone = 0;
  const loop = () => {
    if (!o) {
      const out = rows.filter((r) => r.hasAttribute('data-gb-out'));
      o = out.at(-1) ?? null;
      if (o) { b = rows[rows.indexOf(o) + 1] ?? null; const next = (r) => rows[rows.indexOf(r) + 1]; gone = out.reduce((a, r) => a + (next(r) ? next(r).getBoundingClientRect().top - r.getBoundingClientRect().top : r.getBoundingClientRect().height), 0); }
    }
    if (o && b) {
      if (!o.isConnected || !b.isConnected) return; // Gmail drew its list again: the motion is over
      const shown = getComputedStyle(o).display !== 'none' ? +getComputedStyle(o).opacity : 0;
      window.__s.push([Math.round(performance.now() - t0), +shown.toFixed(2), Math.round(b.getBoundingClientRect().top * 10) / 10, Math.round(top0.get(b) * 10) / 10, gone]);
    }
    if (performance.now() - t0 < 900) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
if (mode === 'busy') await page.evaluate(() => document.addEventListener('keydown', (e) => { if (e.key === 'e') setTimeout(() => { const t = performance.now(); while (performance.now() - t < 120); }, 0); }, true));
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const s = await page.evaluate(() => window.__s);
if (!s.length) { console.log(mode, 'FAIL no row went out'); continue; }
const top0 = s[0][3], end = s.at(-1)[2];
console.log(mode, 'samples', JSON.stringify(s.filter((x, i) => i % 2 === 0).slice(0, 30)));
const firstMove = s.find((x) => x[2] < top0 - 0.5);
if (!firstMove) console.log(mode, 'FAIL the row below never moved up');
// A frame with the row faded out and the row below not yet moving is the still step between two motions.
const still = s.find((x) => x[1] < 0.1 && x[2] >= top0 - 0.5);
if (firstMove && still) console.log(`${mode} FAIL the row below waited for the fade (still at ${still[0]}ms, the leaving row at opacity ${still[1]}): two steps`);
// Once moving, no still frames before it arrives (a pause reads as a second step).
if (firstMove) {
  const moving = s.filter((x) => x[0] >= firstMove[0] && x[2] > end + 0.5);
  let still = 0, worst = 0;
  for (let i = 1; i < moving.length; i++) { still = moving[i][2] === moving[i - 1][2] ? still + 1 : 0; worst = Math.max(worst, still); }
  if (worst >= 3) console.log(`${mode} FAIL the row below stopped ${worst} frames on its way up`);
}
const h = s[0][4];
if (Math.abs(top0 - end - h) > 3) console.log(`${mode} FAIL the row below should end ${h}px up, it moved ${top0 - end}px`);
console.log(mode, 'errors', JSON.stringify(errs));
if (errs.length) console.log(mode, 'FAIL page errors');
await page.close();
}
await ctx.close();
