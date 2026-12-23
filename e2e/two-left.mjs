// A bundle of two, e e (or d d) 0.15s apart: it is cleared, and the next bundle comes, as with one e at a time.
// The second email was not taken for the last one while the first was still on its way out: Gmail's empty list
// stayed, with nothing lit in the panel (QA 2026-12-23, Q296). And z goes back to it.
// node e2e/two-left.mjs <extension dir> <fixture.html>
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
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-route-delay': 200 })) localStorage.setItem(k, String(v));
    document.addEventListener('keydown', (e) => {
      if (['x', 'e', '#', 'j'].includes(e.key)) for (const end = performance.now() + 60; performance.now() < end;);
    });
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const look = () => page.evaluate(() => {
    const p = document.querySelector('gmail-bundles-panel').shadowRoot;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !r.hasAttribute('data-gb-out'));
    return {
      lit: p.querySelector('.bun.on')?.textContent ?? null,
      names: [...p.querySelectorAll('.bun')].map((b) => b.textContent),
      ids: rows.map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')),
    };
  });
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Work')).click());
  await page.waitForTimeout(2500);
  const was = await look();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(250);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(400);
  // Rows seen to come back: an email that was gone shows again.
  await page.evaluate(() => {
    window.__back = [];
    const gone = new Set();
    let was = new Set();
    const f = () => {
      const now = new Set([...document.querySelectorAll('tr.zA')].filter((r) => r.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !r.hasAttribute('data-gb-out') && !r.closest('.gb-row-ghost')).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')));
      for (const id of was) if (!now.has(id)) gone.add(id);
      for (const id of now) if (gone.has(id)) window.__back.push(id);
      was = now;
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.press(key);
  await page.waitForTimeout(150);
  await page.keyboard.press(key);
  await page.waitForTimeout(2200);
  const now = await look();
  console.log(key, JSON.stringify({ was: was.ids, lit: now.lit, ids: now.ids }));
  if (was.ids.length !== 2) fails.push(`${key}: Work has ${was.ids.length} emails, not 2`);
  if (now.ids.some((id) => was.ids.includes(id))) fails.push(`${key}: an email of Work is still there`);
  if (!now.ids.length || !now.lit) fails.push(`${key}: no next bundle, lit ${now.lit}, ${now.ids.length} rows`);
  const again = await page.evaluate(() => [...new Set(window.__back)]);
  if (again.length) fails.push(`${key}: ${again} came back on screen for a moment`);
  await page.keyboard.press('z');
  await page.waitForTimeout(2500);
  const back = await look();
  console.log(key, 'z', JSON.stringify({ lit: back.lit, ids: back.ids }));
  if (!back.lit?.includes('Work') || !back.ids.includes(was.ids[1])) fails.push(`${key}: z did not go back to Work, lit ${back.lit}, ${back.ids}`);
  await ctx.close();
}
await Promise.all([run('e'), run('d')]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
