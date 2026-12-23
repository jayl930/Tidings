// A bundle picked and its last email archived right away, Gmail busy as the next bundle opens: it stays on
// the next one. The watch that keeps Gmail on the bundle picked took it back to the emptied one: "No messages
// matched", nothing lit in the panel (QA 2026-12-23, Q288).
// node e2e/last-soon-after-open.mjs <extension dir> <fixture.html>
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
const errs = [], fails = [];
const round = async (wait) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1 })) localStorage.setItem(k, String(v));
    // Busy as the archived email goes, right before the next bundle is asked for: longer than the watch's step,
    // so the watch looks before the address change is known.
    let held = false;
    new MutationObserver(() => {
      if (!window.__on || held || [...document.querySelectorAll('#tb tr.zA')].length) return;
      held = true;
      for (const end = performance.now() + 300; performance.now() < end;);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4000);
  const at = await page.evaluate(() => {
    const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.textContent.includes('Receipts')).getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  });
  await page.mouse.click(...at);
  await page.waitForTimeout(wait);
  await page.evaluate(() => (window.__on = 1));
  await page.keyboard.press('e');
  await page.waitForTimeout(3500);
  const got = await page.evaluate(() => ({
    hash: decodeURIComponent(location.hash),
    lit: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent ?? null,
    rows: [...document.querySelectorAll('div[role=main] tr.zA')].filter((r) => r.offsetParent).length,
  }));
  console.log(`e ${wait}ms after the click`, JSON.stringify(got));
  if (/receipts/i.test(got.hash) || !got.lit || !got.rows) fails.push(`e at ${wait}ms: went back to the emptied bundle`);
  await page.close();
};
for (const wait of [900, 1150, 1400]) await round(wait);
console.log('errors', JSON.stringify(errs));
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
