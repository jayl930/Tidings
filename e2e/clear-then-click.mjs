// e on a bundle's last email, and another bundle clicked right after: that one shows at once and stays. Within
// ~0.25s the click was lost (it went on to the next bundle all the same), later the next bundle's list showed for a
// frame over the one clicked (QA 2026-12-23, Q316).
// node e2e/clear-then-click.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(name, gap, open) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 8, 'fake-route-delay': 900, 'fake-undo-offer-ms': 300 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4300);
  const pick = (b) => page.locator('gmail-bundles-panel .bun', { hasText: b }).first().click();
  await pick('Acme');
  await page.waitForTimeout(2500);
  if (open) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1200);
  }
  await page.keyboard.press('e');
  await page.waitForTimeout(gap);
  await pick('Newsletters');
  await page.evaluate(() => {
    const t0 = performance.now();
    window.__seen = [];
    const tick = () => {
      const copy = document.getElementById('gb-snap');
      const at = Math.round(performance.now() - t0);
      const ids = [...(copy ?? document.querySelector('div[role=main]')).querySelectorAll('tr.zA')].filter((r) => r.getClientRects().length && +getComputedStyle(r).opacity > 0.1).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop());
      if (at > 100) window.__seen.push({ at, ids });
      requestAnimationFrame(tick);
    };
    tick();
  });
  await page.waitForTimeout(4000);
  const end = await page.evaluate(() => ({ seen: window.__seen, gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean), hash: decodeURIComponent(location.hash), lit: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent ?? '' }));
  const other = end.seen.filter((s) => s.ids.includes('1004') || s.ids.includes('1003'));
  const blank = end.seen.filter((s) => s.at > 600 && !s.ids.length);
  console.log(name, JSON.stringify({ gone: end.gone, hash: end.hash, lit: end.lit, other: other.map((s) => s.at), blank: blank.length }));
  if (JSON.stringify(end.gone) !== '[1003]') fails.push(`${name}: archived ${end.gone}`);
  if (!/Newsletters/i.test(end.lit) || !/newsletters/i.test(end.hash)) fails.push(`${name}: ended on ${end.lit} ${end.hash}`);
  if (other.length) fails.push(`${name}: another bundle's list showed in ${other.length} frames`);
  if (blank.length) fails.push(`${name}: a blank list in ${blank.length} frames`);
  await ctx.close();
}
await Promise.all([run('click at once', 60), run('click 0.15s later', 150), run('click 0.7s later', 700), run('while reading it', 150, true)]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
