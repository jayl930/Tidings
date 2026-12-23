// e on a bundle's last email goes on to the next bundle, on our copy of it until Gmail's list is in. That copy
// rises in and stays. It faded out with the cleared bundle's rows, so the list stood blank for ~0.7s (live
// 2026-12-23, up to 2.7s, Q306). e again on that copy: its row does go.
// node e2e/next-copy-rises.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(again) {
  const tag = again ? 'e, e' : 'e';
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${tag}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-route-delay': 1500, 'fake-undo-offer-ms': 300 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Receipts')).click());
  await page.waitForTimeout(4000);
  // The first row of the next list's copy, frame by frame.
  await page.evaluate(() => {
    window.__seen = [];
    const t0 = performance.now();
    const look = () => {
      const r = document.querySelector('#gb-snap tr.zA');
      if (r) window.__seen.push([Math.round(performance.now() - t0), +(+getComputedStyle(r).opacity).toFixed(2)]);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__seen.length > 0, null, { timeout: 4000 }).catch(() => fails.push(`${tag}: no copy of the next bundle`));
  await page.waitForTimeout(500);
  if (again) await page.keyboard.press('e');
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => window.__seen);
  const last = seen.at(-1)?.[1];
  const full = seen.findIndex(([, o]) => o > 0.95);
  const dips = full < 0 ? [] : seen.slice(full).filter(([, o]) => o < 0.9);
  console.log(tag, seen.length, 'frames, full at', seen[full]?.[0], 'dips', dips.length, 'last', last);
  if (!again && (last !== 1 || dips.length)) fails.push(`${tag}: the next bundle's copy went away, ${dips.length} frames, ${last} at the end`);
  if (again && last > 0.05) fails.push(`${tag}: the row e'd on the copy stayed, ${last}`);
  await ctx.close();
}
await Promise.all([run(false), run(true)]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
