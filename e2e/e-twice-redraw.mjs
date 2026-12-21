// e, then e again a quarter second later on the next row: both rows slide
// out. Gmail then draws its list again for the first archive, before it has
// done the second, so the second row comes back as a new element. That new
// row showed: the second conversation popped back in and the rows below
// jumped down a row for ~1.4s, until Gmail's next redraw took it out and
// they jumped up again (QA Q136, live 2026-12-21). It stays out.
// The rows below glide up for the second row too: its glide was set over
// the first one's and wiped when that one ended, so they sat still and
// jumped up a row when the second row went (QA Q137).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-archive-delay', '850'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
// Gmail's cursor on the 2nd row; the 2nd and 3rd rows go.
await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
await page.keyboard.press('j');
await page.waitForTimeout(400);
// As live, focus on Gmail's cursor row.
await page.evaluate(() => { const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); c.tabIndex = -1; c.focus({ preventScroll: true }); });
const names = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const name = (r) => r.querySelector('[name]')?.getAttribute('name');
  const i = rows.findIndex((r) => r.classList.contains('btb'));
  window.__f = []; const t0 = performance.now();
  const gone = [name(rows[i]), name(rows[i + 1])], stay = name(rows[i + 2]);
  const loop = () => {
    const now = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getBoundingClientRect().height > 0 && getComputedStyle(r).display !== 'none');
    const shown = now.filter((r) => gone.includes(name(r)) && +getComputedStyle(r).opacity > 0.5).map(name);
    const s = now.find((r) => name(r) === stay);
    window.__f.push([Math.round(performance.now() - t0), shown.join('+'), s ? Math.round(s.getBoundingClientRect().top) : null]);
    if (performance.now() - t0 < 3500) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { gone, stay };
});
await page.keyboard.press('e');
await page.waitForTimeout(240);
await page.keyboard.press('e');
await page.waitForTimeout(3600);
const f = await page.evaluate(() => window.__f);
const out = await page.evaluate(() => (window.__rm || []).length);
let o = [], last = '';
for (const x of f) { const k = x.slice(1).join(','); if (k !== last) { o.push(x.join(' ')); last = k; } }
console.log(JSON.stringify(names), 'archived', out, '\n' + o.slice(0, 30).join('\n'));
// After both have started fading (~0.5s on), neither shows again.
const back = f.filter(([t, s]) => t > 600 && s);
if (back.length) console.log(`FAIL ${back[0][1]} showed again at ${back[0][0]}ms (${back.length} frames)`);
// The row under them goes up once: never down again.
let down = 0;
for (let i = 1; i < f.length; i++) if (f[i][2] !== null && f[i - 1][2] !== null && f[i][2] > f[i - 1][2] + 0.5) down++;
if (down) console.log(`FAIL the row below went down again (${down} frames)`);
// Up in a glide: no single frame takes most of a row.
const ys = f.map((x) => x[2]).filter((y) => y !== null);
const travel = ys[0] - Math.min(...ys);
let big = 0;
for (let i = 1; i < ys.length; i++) big = Math.max(big, ys[i - 1] - ys[i]);
console.log('row below travel', travel, 'biggest step', big);
if (big > 8 && big > travel * 0.3) console.log(`FAIL the row below jumped ${big}px in one frame`);
if (out < 2) console.log('FAIL both should be archived, archived', out);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
