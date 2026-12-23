// On a bundle's copy, e e 0.15s apart, then z z: every row on one path.
// The second row still glided up for the first one as it left, and its own motion took the glide's place: it dropped
// back a whole row for a frame, over the next one's text (QA 2026-12-23, Q295).
// node e2e/copy-two-out.mjs <extension dir> <fixture.html>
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
const page = await ctx.newPage(), errs = [], fails = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => {
  for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 1700 })) localStorage.setItem(k, String(v));
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const bundle = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(t)).click(), t);
await bundle('Newsletters');
await page.waitForTimeout(2500);
await bundle('Work');
await page.waitForTimeout(2500);
// Gmail takes its time over the list: all of it happens on the copy.
await page.evaluate(() => localStorage.setItem('fake-route-delay', '2600'));
await bundle('Newsletters');
await page.waitForSelector('#gb-snap tr.zA');
await page.waitForTimeout(300);
await page.evaluate(() => {
  window.__tops = [];
  const f = () => {
    const at = {};
    for (const r of [...document.querySelectorAll('#gb-snap tr.zA')].slice(0, 12)) at[r.querySelector('[data-thread-id]').getAttribute('data-thread-id')] = r.getBoundingClientRect().top;
    window.__tops.push([Math.round(performance.now()), at]);
    requestAnimationFrame(f);
  };
  f();
});
for (const [name, key, dir] of [['e e', 'e', 1], ['z z', 'z', -1]]) {
  await page.evaluate(() => (window.__tops.length = 0));
  await page.keyboard.press(key);
  await page.waitForTimeout(150);
  await page.keyboard.press(key);
  await page.waitForTimeout(550);
  if (!(await page.evaluate(() => !!document.getElementById('gb-snap')))) fails.push(`${name}: the copy was gone, nothing checked`);
  // The way a row goes against: down on e e, up on z z.
  const back = await page.evaluate((dir) => {
    let worst = { by: 0 };
    const was = {};
    for (const [t, at] of window.__tops) for (const [id, y] of Object.entries(at)) {
      const by = (y - (was[id] ?? y)) * dir;
      if (by > worst.by) worst = { by: Math.round(by * 10) / 10, id, t };
      was[id] = y;
    }
    return { ...worst, frames: window.__tops.length };
  }, dir);
  console.log(name, JSON.stringify(back));
  if (back.frames < 15) fails.push(`${name}: only ${back.frames} frames`);
  if (back.by > 3) fails.push(`${name}: a row went back by ${back.by}px`);
}
if (errs.length) fails.push(...errs);
await ctx.close();
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
