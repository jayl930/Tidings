// Right split: an email opens and the one-line rows become taller ones (Jay
// 2026-12-23). All but the row opened stood somewhere else in one frame (up to
// 360px off) while the list still glided to its place. They go from where they
// were to where they are, over each other in their own order, and back on a
// close, without a scrollbar coming and going meanwhile.
// Live on 1.0.426 both moves also had a second step: a sideways scrollbar for
// as long as the email slid in (the list 15px lower once it went), and on a
// close the rows kept their tall shape 60-110ms at the list's full width.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', ignoreDefaultArgs: ['--hide-scrollbars'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1273, height: 760 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => {
  for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-keep-place': 1, 'fake-more-news': 9, 'fake-narrow-rows': 1 })) localStorage.setItem(k, String(v));
  // Rows as tall as Gmail's, live: 40px in one line, 80px in three.
  addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.textContent = '.ae4 table,.ae4 tbody{display:block}.ae4 tr.zA{display:flex;height:40px;align-items:center}.ae4 tr.zA td{border:0!important;padding:0 6px!important}.ae4.Zs tr.zA{height:80px;flex-wrap:wrap;align-content:center}.ae4.Zs tr.zA td{width:100%}';
    document.body.append(s);
  });
  // Gmail lays its toolbar out for the email's place first, too wide with our panel there (live 2026-12-23, Q315).
  addEventListener('mousedown', (e) => {
    const main = e.target.closest?.('tr.zA')?.closest('div[role=main]');
    if (!main || document.querySelector('.Nu.S3 h2.hP')?.offsetParent) return;
    main.parentElement.style.overflow = 'auto hidden';
    const wide = document.createElement('div');
    wide.style.cssText = `height:1px;width:${main.offsetWidth + 145}px`;
    setTimeout(() => main.parentElement.append(wide), 10);
    setTimeout(() => wide.remove(), 120);
  }, true);
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);

const watch = () => page.evaluate(() => {
  window.__u = [];
  window.__uOn = true;
  const tick = () => {
    if (!window.__uOn) return;
    const rows = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter((r) => r.offsetParent);
    const box = rows[0].closest('.Nu'), b = box.getBoundingClientRect();
    const rects = rows.map((r) => r.getBoundingClientRect());
    // The row that shows just inside each row's top edge is that row.
    const under = rects.filter((r, i) => r.top > b.top + 1 && r.top + 6 < b.bottom && document.elementFromPoint(b.left + 200, r.top + 6)?.closest('tr.zA') !== rows[i]).length;
    let side = 0;
    for (let n = box; n && n !== document.body; n = n.parentElement) if (n.offsetHeight - n.clientHeight > 10) side++;
    const shape = `${box.offsetWidth} ${rows[0].offsetHeight}`;
    window.__u.push({ side, shape, h: rows[0].offsetHeight, tops: rects.map((r) => Math.round(r.top)), under, bar: box.offsetWidth - box.clientWidth });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const seen = () => page.evaluate(() => { window.__uOn = false; return window.__u; });
const says = [];
const judge = (name, f) => {
  const at = f.findIndex((x) => x.h !== f[0].h);
  if (at < 1) return void says.push(`${name}: the rows kept their shape: the test proves nothing`);
  const was = f[at - 1].tops, first = f[at].tops, end = f.at(-1).tops;
  const far = was.map((y, i) => i).filter((i) => Math.abs(end[i] - was[i]) > 60);
  const jumped = far.filter((i) => Math.abs(first[i] - was[i]) > Math.abs(end[i] - was[i]) * 0.5);
  console.log(name, 'rows that go far', far.length, 'there in the first frame', jumped.length, JSON.stringify({ was, first, end }));
  if (!far.length) says.push(`${name}: no row goes anywhere: the test proves nothing`);
  if (jumped.length) says.push(`${name}: ${jumped.length} rows jumped to their place`);
  const shapes = [...new Set(f.map((x) => x.shape))];
  if (shapes.length !== 2) says.push(`${name}: the rows changed shape in another frame than the list its width: ${shapes.join(' → ')}`);
  const side = f.filter((x) => x.side).length;
  if (side) says.push(`${name}: a sideways scrollbar, ${side} frames`);
  const under = f.filter((x) => x.under).length;
  if (under) says.push(`${name}: a row lay under the one above it, ${under} frames`);
  const bars = [...new Set(f.slice(at).map((x) => x.bar))];
  if (bars.length > 1) says.push(`${name}: the scrollbar came and went: ${bars}`);
};
const row = page.locator('div[role=main]:not([id]) tr.zA').nth(9);
await row.evaluate((r) => r.addEventListener('mousedown', () => { document.querySelectorAll('tr.zA.btb').forEach((x) => x.classList.remove('btb')); r.classList.add('btb'); }, { once: true }));
await watch();
await row.click({ position: { x: 300, y: 15 }, delay: 80 });
await page.waitForTimeout(1000);
judge('open', await seen());
await watch();
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1000);
judge('close', await seen());
// Nothing of ours stays on the rows or the list.
const left = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not([id]) .Nu.tf, div[role=main]:not([id]) tr.zA')].filter((e) => /will-change|background|overflow-y/.test(e.getAttribute('style') ?? '')).length);
if (left) says.push(`styles left on ${left} elements`);
for (const s of says) console.log('FAIL', s);
console.log('errors', JSON.stringify(errs));
await ctx.close();
process.exit(0);
