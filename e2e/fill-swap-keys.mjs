// A key right while a label fill has the label off (~0.2-0.5s, out of sight) waits like the rest of the
// fill's: e, d, ↓ and → were lost then (film, QA 2026-12-23, Q302).
// node e2e/fill-swap-keys.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(key, ms) {
  const name = `${key} at ${ms}ms`;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  const log = [];
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  page.on('console', (m) => /dbg/.test(m.text()) && log.push(m.text()));
  await page.addInitScript(() => {
    localStorage.setItem('gb-debug', '1');
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-label-menu': 1, 'fake-label-menu-delay': 60, 'fake-label-work-ms': 300, 'fake-label-toast-ms': 250 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.locator('gmail-bundles-panel .bun[data-key*="Work"]').click();
  // The fill: Gmail's label menu is up, out of sight, and the copy stands over the list.
  await page.waitForFunction(() => document.body.classList.contains('gb-relabel') && document.querySelector('#gb-snap'), null, { timeout: 15000, polling: 'raf' });
  await page.waitForTimeout(ms);
  await page.keyboard.press(key);
  await page.waitForTimeout(3500);
  const end = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].map((r) => (r.classList.contains('btb') ? '>' : '') + r.innerText.replace(/\s+/g, ' ').slice(0, 14)),
    open: document.querySelector('h2.hP')?.textContent ?? null,
  }));
  console.log(name, JSON.stringify(end), log.filter((l) => /dropped|relabel Work/.test(l)).join(' | ').slice(0, 160));
  if (!log.some((l) => /relabel Work/.test(l))) fails.push(`${name}: no fill ran`);
  if ((key === 'e' || key === 'd') && end.rows.length !== 1) fails.push(`${name}: the row is still there`);
  if (key === 'ArrowDown' && !end.rows[1]?.startsWith('>')) fails.push(`${name}: the cursor did not go down`);
  if (key === 'ArrowRight' && end.open !== 'Linear') fails.push(`${name}: no email opened`);
  await ctx.close();
}
const cases = [['e', 60], ['e', 200], ['e', 400], ['d', 300], ['ArrowDown', 300], ['ArrowRight', 300]];
for (let i = 0; i < cases.length; i += 3) await Promise.all(cases.slice(i, i + 3).map((c) => run(...c)));
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS');
if (errs.length) console.log('errors', errs);
process.exit(fails.length || errs.length ? 1 : 0);
