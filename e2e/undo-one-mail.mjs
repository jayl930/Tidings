// e on a bundle of one email, then z before Gmail has offered its Undo: the row comes back at once and stays,
// its bundle stays in the panel, lit (QA 2026-12-23, Q331). Before: an empty list with no bundle lit until Gmail had
// put the email back, up to a second later (live: the row showed for 0.1s first, then went again).
// node e2e/undo-one-mail.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const fails = [];
async function run(gap) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fails.push(`${gap}ms: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 1, 'fake-nav-closes': 70, 'fake-route-delay': 800, 'fake-undo-offer-ms': 500 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4200);
  // Every frame: is the row on screen, is Acme lit?
  await page.evaluate(() => {
    const frames = (window.__frames = []);
    const shown = (r) => r.getClientRects().length && +getComputedStyle(r).opacity > 0.1 && getComputedStyle(r).visibility !== 'hidden';
    const look = () => {
      const list = document.getElementById('gb-snap') ?? document.querySelector('div[role=main]');
      const row = [...list.querySelectorAll('tr.zA')].some((r) => r.querySelector('[data-thread-id$="1003"]') && shown(r));
      const lit = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent ?? '';
      frames.push([Date.now(), row, lit.includes('Acme')]);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.locator('gmail-bundles-panel .bun', { hasText: 'Acme' }).first().click();
  await page.waitForTimeout(190);
  await page.keyboard.press('e');
  await page.waitForTimeout(gap);
  const zAt = Date.now();
  await page.keyboard.press('z');
  await page.waitForTimeout(4000);
  const { frames, archived } = await page.evaluate(() => ({ frames: window.__frames, archived: data.flatMap((d, i) => (d[5] ? [1000 + i] : [])) }));
  const after = frames.filter(([t]) => t >= zAt);
  const back = after.findIndex(([, row]) => row);
  // How long the frames for which it holds were on screen.
  const time = (list, holds) => list.reduce((ms, f, i) => (i && holds(list[i - 1]) ? ms + f[0] - list[i - 1][0] : ms), 0);
  const wait = back < 0 ? Infinity : after[back][0] - zAt;
  const gone = back < 0 ? 0 : time(after.slice(back), ([, row]) => !row);
  const dark = time(after.filter(([t]) => t > zAt + 150), ([, , lit]) => !lit);
  console.log(`z ${gap}ms after e: row back after ${wait}ms, gone again ${gone}ms, bundle not lit ${dark}ms`);
  if (wait > 250) fails.push(`${gap}ms: the row came back only after ${wait}ms`);
  if (gone > 40) fails.push(`${gap}ms: the row left again for ${gone}ms`);
  if (dark > 40) fails.push(`${gap}ms: no light on its bundle for ${dark}ms`);
  if (archived.length) fails.push(`${gap}ms: ${archived} left archived`);
  await ctx.close();
}
await Promise.all([640, 700, 760].map(run));
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
