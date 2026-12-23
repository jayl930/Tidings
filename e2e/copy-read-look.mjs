// An unread email read in the right split, then z after e, or its bundle again after another one: our copy
// of the list shows it read. It was bold there until Gmail's list came (film, QA 2026-12-23, Q300).
// node e2e/copy-read-look.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(key) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${key}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-route-delay': 500 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  // A real click: only then does the email count as left by the user.
  const click = (name) => page.locator(`gmail-bundles-panel .bun[data-key*="${name}"]`).click();
  await click('Newsletters');
  await page.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(250);
  }
  const row = await page.evaluate(() => {
    const r = document.querySelector('div[role=main]:not(#gb-snap) tr.btb');
    return { id: r.querySelector('[data-thread-id]').getAttribute('data-thread-id'), unread: r.classList.contains('zE') };
  });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1500);
  const read = await page.evaluate((id) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.innerHTML.includes(id))?.classList.contains('yO'), row.id);
  await page.evaluate((id) => {
    window.__look = [];
    const f = () => {
      const r = [...document.querySelectorAll('#gb-snap tr.zA')].find((x) => x.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === id);
      if (r) window.__look.push(r.classList.contains('zE') ? 'unread' : 'read');
      requestAnimationFrame(f);
    };
    f();
  }, row.id);
  if (key === 'e, z') {
    await page.keyboard.press('e');
    await page.waitForTimeout(1500);
    await page.keyboard.press('z');
  } else {
    // By script: the app doesn't see the user leave the email. Gmail's "marked as read" of our own must not count as an archive (live, Q301).
    if (key === 'by script') await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun[data-key*="Work"]').click());
    else await click('Work');
    await page.waitForTimeout(2000);
    await click('Newsletters');
  }
  await page.waitForTimeout(2000);
  const look = await page.evaluate(() => window.__look);
  console.log(key, JSON.stringify({ row, read, frames: look.length, look: [...new Set(look)] }));
  if (!row.unread || !read) fails.push(`${key}: the row was not unread, then read by opening it`);
  if (!look.length) fails.push(`${key}: no copy with the row came up`);
  if (look.includes('unread')) fails.push(`${key}: unread on the copy for ${look.filter((x) => x === 'unread').length} frames`);
  await ctx.close();
}
await Promise.all([run('e, z'), run('another bundle'), run('by script')]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
