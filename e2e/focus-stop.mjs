// Gmail puts the focus on an empty stop of its own at the page's end when the row that had it is archived, and
// leaves it there: the next e, ↓ or ↑ did nothing (live 2026-12-23, 3 of 24, Q313).
// node e2e/focus-stop.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(name, act, want) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.locator('gmail-bundles-panel .bun[data-key*="Newsletters"]').click();
  await page.waitForTimeout(2500);
  const stop = () => page.evaluate(() => {
    const box = document.createElement('div');
    box.className = 'tVu25';
    box.innerHTML = '<div tabindex="0"></div>';
    document.body.append(box);
    box.firstElementChild.focus();
    return document.activeElement === box.firstElementChild;
  });
  if (!(await stop())) fails.push(`${name}: no focus on the stop`);
  await act(page, stop);
  await page.waitForTimeout(2500);
  const end = await page.evaluate(() => ({
    at: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getClientRects().length).findIndex((r) => r.classList.contains('btb')),
    gone: data.filter((d) => d[5]).length,
    panel: document.activeElement?.tagName.toLowerCase() === 'gmail-bundles-panel',
  }));
  console.log(name, JSON.stringify(end));
  if (JSON.stringify(end) !== JSON.stringify(want)) fails.push(`${name}: ${JSON.stringify(end)}, not ${JSON.stringify(want)}`);
  await ctx.close();
}
const press = (...keys) => async (page) => { for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(400); } };
await Promise.all([
  run('e', press('e'), { at: 0, gone: 1, panel: false }),
  run('ArrowDown', press('ArrowDown'), { at: 1, gone: 0, panel: false }),
  run('ArrowLeft', press('ArrowLeft'), { at: 0, gone: 0, panel: true }),
]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
