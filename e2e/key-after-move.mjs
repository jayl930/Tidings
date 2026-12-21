// e pressed right after k, before Gmail has moved its cursor (Gmail takes
// j / k a moment later, 15-35ms live). e took the row the cursor was leaving
// while Gmail's own x and e went to the new one: one row faded out and
// came back 4s later, the other went with no motion (live 2026-12-21, QA
// Q142). e now waits for the cursor and archives the row k went to.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
let failed = false;
const fail = (m) => { failed = true; console.log('FAIL ' + m); };
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-jk-frames', 'slow'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
for (const k of ['j', 'j']) { await page.keyboard.press(k); await page.waitForTimeout(300); }
await page.evaluate(() => { const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); c.tabIndex = -1; c.focus({ preventScroll: true }); });
const ids = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const id = (r) => +r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1] - 1000;
  const i = rows.findIndex((r) => r.classList.contains('btb'));
  window.__faded = new Set();
  const t0 = performance.now();
  const loop = () => {
    for (const r of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA[data-gb-out]')) window.__faded.add(id(r));
    if (performance.now() - t0 < 2500) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { from: id(rows[i]), to: id(rows[i - 1]) };
});
await page.keyboard.press('k');
await page.waitForTimeout(10);
await page.keyboard.press('e');
await page.waitForTimeout(2600);
const end = await page.evaluate(() => ({ rm: window.__rm || [], faded: [...window.__faded] }));
console.log(JSON.stringify(ids), JSON.stringify(end));
if (end.rm.length !== 1 || end.rm[0] !== ids.to) fail(`k then e archived ${JSON.stringify(end.rm)}, expected the row k went to (${ids.to})`);
if (end.faded.some((x) => !end.rm.includes(x))) fail(`a row faded out that was not archived: ${JSON.stringify(end.faded)}`);
if (errs.length) fail('page errors ' + JSON.stringify(errs));
console.log(failed ? 'FAILED' : 'passed');
await ctx.close();
