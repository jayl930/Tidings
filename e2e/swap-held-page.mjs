// z: the copy's rows make room, and Gmail's list takes over with the page held up since (Gmail drawing it).
// The motion had run on beside the busy page, but the page read its last frame: the rows glided up from
// 25px higher a second time (film, QA 2026-12-23, Q299).
// node e2e/swap-held-page.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(hold, list) {
  const key = `${hold}ms a key, ${list}ms a list`;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${key}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-route-delay': 300, 'fake-split-late': 1, 'fake-undo-offer-ms': 300, 'fake-late-out': 1700, 'fake-open-fetch': 120 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(250);
  }
  // Each of our j that takes Gmail's cursor back to the row, under the copy, holds the page up.
  // And Gmail's work on the list it searches.
  await page.evaluate(([ms, list]) => {
    const busy = (ms) => { for (const end = performance.now() + ms; performance.now() < end;); };
    document.addEventListener('keydown', (e) => { if (!['Shift', 'Control'].includes(e.key)) busy(ms); });
    addEventListener('hashchange', () => busy(list));
  }, [hold, list]);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__seen = [];
    const top = () => {
      const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((x) => x.offsetParent)[6];
      return r && Math.round(r.getBoundingClientRect().top);
    };
    let up = false, down = false;
    const f = () => {
      const snap = !!document.getElementById('gb-snap');
      if (snap) up = true;
      if (up && !snap) down = true;
      if (down) window.__seen.push(top());
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.press('z');
  await page.waitForTimeout(2200);
  const seen = await page.evaluate(() => window.__seen);
  const tops = [...new Set(seen)];
  console.log(key, JSON.stringify({ frames: seen.length, tops }));
  if (!seen.length) fails.push(`${key}: no copy came and went`);
  if (tops.length > 1) fails.push(`${key}: the rows moved again once Gmail's list was in: ${tops}`);
  await ctx.close();
}
await Promise.all([run(60, 300), run(60, 250), run(80, 300)]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
