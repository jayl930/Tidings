// Bundles with one or two emails, keys pressed quickly: each e takes the email seen, z brings that one back, and
// the last one out leads on to the next bundle (QA 2026-12-23, Q309-Q312).
// node e2e/small-bundles.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(name, bundle, wait, steps, want, fake = {}, ends = null) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript((fake) => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 1, 'fake-label-menu': 1, 'fake-label-menu-delay': 60, 'fake-label-work-ms': 150, 'fake-label-toast-ms': 250, 'fake-nav-closes': 70, 'fake-route-delay': 900, 'fake-undo-offer-ms': 300, ...fake })) localStorage.setItem(k, String(v));
  }, fake);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4200);
  const pick = (b) => page.locator('gmail-bundles-panel .bun', { hasText: b }).first().click();
  await pick(bundle);
  await page.waitForTimeout(wait);
  for (const [key, ms] of steps) {
    if (key.length > 1 && !key.startsWith('Arrow')) await pick(key);
    else await page.keyboard.press(key);
    await page.waitForTimeout(ms);
  }
  await page.waitForTimeout(5000);
  const end = await page.evaluate(() => ({
    gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean),
    rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getClientRects().length).length > 0,
    labels: data[2][2].join(),
    lit: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent ?? '',
  }));
  console.log(name, JSON.stringify(end));
  if (JSON.stringify(end.gone) !== JSON.stringify(want)) fails.push(`${name}: archived ${end.gone}, not ${want}`);
  if (!end.rows || !end.lit) fails.push(`${name}: left on an empty list`);
  if (ends && !end.lit.includes(ends)) fails.push(`${name}: ended on ${end.lit}, not ${ends}`);
  if (!end.labels.includes('Work')) fails.push(`${name}: a label was lost`);
  await ctx.close();
}
await Promise.all([
  run('e, e, z: the second one back', 'Work', 200, [['e', 80], ['e', 2200], ['z', 300]], [1002]),
  run('→, e, another bundle, in a label fill', 'No label', 2500, [['ArrowRight', 60], ['e', 60], ['Acme', 1500]], [1002]),
  run('e, e, another bundle, in a label fill', 'No label', 2500, [['e', 60], ['e', 60], ['Acme', 1500]], [1002, 1005]),
  run('e, another bundle and back, before the list is in', 'Receipts', 150, [['e', 100], ['Work', 100], ['Receipts', 300]], [1004]),
  run('the other one leaves by itself', 'No label', 2500, [['ArrowDown', 200], ['e', 3000]], [1005]),
]);
// z while the clear of a one-email bundle is still under way: back, and it stays there (live 2026-12-23, Q323).
await Promise.all([180, 230, 280].map((ms) => run(`e, z after ${ms}ms`, 'Acme', 190, [['e', ms], ['z', 300]], [], { 'fake-route-delay': 300, 'fake-undo-offer-ms': 0 }, 'Acme')));
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
