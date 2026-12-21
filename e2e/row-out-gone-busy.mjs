// d (delete) on a row: Gmail takes the row out early, inside a long task
// (live 2026-12-21, QA Q140: no frame from the key to 0.25s). The rows below
// had been gliding up all that time off the main thread, but the page's
// computed style still said they had not started: they were put back down
// and glided up a second time. After the long task the row below must show
// near the end of its way up, and only go on from there.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
// Gmail's own removal comes much later; the test takes the row out itself.
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '4'); localStorage.setItem('fake-late-out', '5000'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
await page.keyboard.press('j');
await page.waitForTimeout(400);
await page.evaluate(() => {
  window.__s = []; const t0 = performance.now();
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const o = document.activeElement.closest('tr.zA') ?? rows.find((r) => r.classList.contains('btb'));
  const b = rows[rows.indexOf(o) + 1];
  window.__top0 = b.getBoundingClientRect().top;
  window.__end = window.__top0 - (b.getBoundingClientRect().top - o.getBoundingClientRect().top);
  // Like Gmail's delete: busy, the row out, busy again, all in one task.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'e') return;
    setTimeout(() => {
      const out = document.querySelector('tr.zA[data-gb-out]');
      let t = performance.now(); while (performance.now() - t < 120);
      window.__took = performance.now() - t0;
      out?.remove();
      t = performance.now(); while (performance.now() - t < 130);
    }, 0);
  }, true);
  const loop = () => {
    window.__s.push([Math.round(performance.now() - t0), Math.round(b.getBoundingClientRect().top * 10) / 10]);
    if (performance.now() - t0 < 1000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
await page.keyboard.press('e');
await page.waitForTimeout(1300);
const r = await page.evaluate(() => ({ s: window.__s, top0: window.__top0, end: window.__end, took: window.__took }));
const after = r.s.find((x) => r.took && x[0] > r.took);
const travel = r.top0 - r.end;
console.log('top', r.top0, 'end', r.end, 'row out at', Math.round(r.took ?? -1), 'first frame after', JSON.stringify(after), 'last', JSON.stringify(r.s.at(-1)));
if (!r.took) console.log('FAIL no row was marked to go out');
else if (!after) console.log('FAIL no frame after the row went');
else if (after[1] - r.end > travel / 3) console.log(`FAIL the row below was put back ${Math.round(after[1] - r.end)}px of ${travel} down after the long task: it glides twice`);
if (after) {
  const rest = r.s.filter((x) => x[0] >= after[0]);
  const down = rest.find((x, i) => i && x[1] - rest[i - 1][1] > 1);
  if (down) console.log(`FAIL the row below went down again at ${down[0]}ms (${down[1]})`);
}
if (Math.abs(r.s.at(-1)[1] - r.end) > 2) console.log(`FAIL the row below ended at ${r.s.at(-1)[1]}, not ${r.end}`);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
