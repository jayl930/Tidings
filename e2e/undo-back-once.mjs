// z when Gmail puts the row back in its own list itself: our motion begins on
// Gmail's row, and a moment later the bundle is searched again under a copy.
// The copy played the motion from its start: the row below glided down, went
// back up and glided again (live 2026-12-21, 1.0.364). Now the row below
// moves down once, and the row back fades in once.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', (m) => { if (/undo|snapshot|row/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1200'); localStorage.setItem('fake-undo-readd', '1'); localStorage.setItem('fake-undo-toast-late', '140'); });
if (process.env.DBGLOG) await page.evaluate(() => localStorage.setItem('gb-debug', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const names = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !r.hasAttribute('data-gb-out')).map((r) => r.querySelector('[name]')?.getAttribute('name')));
const start = await names();
const name = start[1], below = start[2];
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('e');
await page.waitForTimeout(1500);
const rec = page.evaluate(([name, below]) => new Promise((done) => {
  const f = []; const t0 = performance.now();
  const find = (n) => {
    const snap = document.getElementById('gb-snap');
    const pool = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')];
    return pool.find((r) => r.querySelector('[name]')?.getAttribute('name') === n && r.getBoundingClientRect().height > 0 && getComputedStyle(r).display !== 'none');
  };
  const loop = () => {
    const b = find(below), r = find(name);
    f.push([Math.round(performance.now() - t0), b ? Math.round(b.getBoundingClientRect().top * 10) / 10 : null, r ? +(+getComputedStyle(r).opacity).toFixed(2) : null, !!document.getElementById('gb-snap')]);
    if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else done(f);
  };
  requestAnimationFrame(loop);
}), [name, below]);
await page.keyboard.press('z');
const f = await rec;
const tops = f.filter((x) => x[1] != null);
if (process.env.DBGLOG) { let p = ''; for (const x of f) { const k = x.slice(1).join(' '); if (k !== p) console.log('   ', x[0], k); p = k; } }
console.log('snapshot seen', f.some((x) => x[3]), 'row below from', tops[0]?.[1], 'to', tops.at(-1)?.[1]);
// The row below makes room once: down only, never back up on the way.
let lo = Infinity, back = 0;
for (const x of tops) { lo = Math.min(lo, x[1]); }
let peak = -Infinity;
for (const x of tops) { if (x[1] > peak) peak = x[1]; else if (peak - x[1] > 2) back = Math.max(back, peak - x[1]); }
if (back) console.log(`FAIL the row below went back up ${Math.round(back)}px and made room again (two motions)`);
let op = -Infinity, drop = 0;
for (const x of f) if (x[2] != null) { if (x[2] > op) op = x[2]; else if (op - x[2] > 0.15) drop = Math.max(drop, op - x[2]); }
if (drop) console.log(`FAIL the row back faded in twice (opacity fell ${drop.toFixed(2)})`);
if (!f.some((x) => x[3])) console.log('FAIL no search again under a copy (the case is not tested)');
const end = await names();
if (!end.includes(name)) console.log('FAIL the row is not back');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
