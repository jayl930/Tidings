// e, then e on the next row ~0.8s later: Gmail draws its whole list again for the first archive just as the
// second row is on its way out. Every row is a new element then: the leaving row was gone in one frame, the gap
// stayed ~0.15s and the rows below jumped up a row (QA 2026-12-23, Q289). The motion goes on instead.
// node e2e/redraw-midway.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  viewport: { width: 1280, height: 800 },
});
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [], fails = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => {
  for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-archive-delay': 850 })) localStorage.setItem(k, String(v));
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300); }
let midway = 0;
// ms from the second e to Gmail's redraw, about.
for (const before of [170, 110, 60]) {
  await page.keyboard.press('e');
  await page.waitForTimeout(700);
  // The second e from the page's side, so its distance to the redraw is known: right after the first row went from the list.
  await page.evaluate(() => {
    const id = (r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id');
    const list = () => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter((r) => r.getBoundingClientRect().height > 0);
    const at = list(), i = at.findIndex((r) => r.classList.contains('btb'));
    const leaving = id(at[i]), below = id(at[i + 1]), el = at[i];
    window.__f = [];
    const t0 = performance.now();
    const look = () => {
      const l = list(), a = l.find((r) => id(r) === leaving), b = l.find((r) => id(r) === below);
      window.__f.push({ t: Math.round(performance.now() - t0), out: a ? +(+getComputedStyle(a).opacity).toFixed(2) : null, y: b ? Math.round(b.getBoundingClientRect().top * 10) / 10 : null, again: !el.isConnected });
      if (performance.now() - t0 < 1200) requestAnimationFrame(look);
    };
    look();
  });
  await page.waitForTimeout(Math.max(0, 850 - 700 - before) + 1);
  await page.keyboard.press('e');
  await page.waitForTimeout(3200);
  const f = await page.evaluate(() => window.__f);
  const went = f.findIndex((x) => x.out !== null && x.out < 1), drew = f.findIndex((x) => x.again);
  const mid = went >= 0 && drew > went && f[drew - 1].out > 0.15;
  if (mid) midway++;
  let step = 0, gap = 0;
  for (let i = 1; i < f.length; i++) if (f[i].y !== null && f[i - 1].y !== null) step = Math.max(step, (f[i - 1].y - f[i].y) / Math.max(1, (f[i].t - f[i - 1].t) / 16.7));
  const ys = f.map((x) => x.y).filter((y) => y !== null), travel = Math.max(...ys) - Math.min(...ys);
  // How far the fade fell at the redraw, beyond a frame or two of its own.
  if (mid) gap = f[drew - 1].out - (f[drew].out ?? 0);
  console.log(`redraw ${drew > 0 ? f[drew].t : '-'}ms, row out from ${went > 0 ? f[went].t : '-'}ms, midway ${mid}, travel ${travel.toFixed(1)}, biggest step ${step.toFixed(1)}, fade fell ${gap.toFixed(2)} at the redraw`);
  if (mid && gap > 0.45) fails.push(`the leaving row was gone at once (${gap.toFixed(2)})`);
  if (step > travel * 0.5) fails.push(`the rows below jumped ${step.toFixed(1)}px of ${travel.toFixed(1)} in a frame`);
  if (travel < 10) fails.push('the rows below did not close up');
}
if (!midway) fails.push('no redraw came midway: nothing checked');
console.log('errors', JSON.stringify(errs));
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
