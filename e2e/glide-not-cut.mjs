// A row leaves (e, or the bundle's label taken off with l) while Gmail holds
// the page up right after the key: the browser starts the glide of the rows
// below only at the next frame, and its end, counted from the key, cut it
// short: the rows jumped the last ~12px (QA 2026-12-22, Q272). It runs its
// whole 0.25s from the first frame now.
// node e2e/glide-not-cut.mjs <extension dir> <fixture.html>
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
const fails = [];
const run = async (name, key, gone) => {
  const page = await ctx.newPage();
  await page.addInitScript((gone) => {
    for (const [k, v] of Object.entries({
      'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-label-menu': 1,
      'fake-label-menu-delay': 60, 'fake-late-out': gone,
    })) localStorage.setItem(k, String(v));
  }, gone);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(3500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3000);
  for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); }
  await page.evaluate(() => {
    // The rows' glides, whoever set them: still there in how many ms after the first frame.
    const gliding = () => document.getAnimations().some((a) => a.effect?.target?.matches?.('div[role="main"]:not(#gb-snap) tr.zA:not([data-gb-out])') && a.effect.getKeyframes().some((k) => 'transform' in k));
    window.__g = {};
    new MutationObserver((recs, mo) => {
      if (!recs.some(({ target: t }) => t.hasAttribute('data-gb-out'))) return;
      mo.disconnect();
      const look = () => {
        if (gliding()) requestAnimationFrame(look);
        else window.__g.to = performance.now();
      };
      requestAnimationFrame(() => { window.__g.from = performance.now(); look(); });
      for (const end = performance.now() + 180; performance.now() < end;);
    }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-gb-out'] });
  });
  await key(page);
  await page.waitForTimeout(1500);
  const { from, to } = await page.evaluate(() => window.__g);
  const ran = Math.round(to - from);
  console.log(name, 'glide ran', ran, 'ms');
  // 50ms before it starts and 200ms of glide.
  if (!(ran >= 245)) fails.push(`${name}: the glide was cut after ${ran}ms`);
  await page.close();
};
await run('e', (page) => page.keyboard.press('e'), 900);
await run('l', async (page) => {
  await page.keyboard.press('l');
  await page.waitForTimeout(400);
  await page.keyboard.type('newsl');
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
}, 900);
// On a bundle's copy (Gmail still loads the list), e, and z: added to another
// one ('add'), an animation runs on the page's own thread and stands still
// for as long as Gmail is busy (Q274).
{
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-route-delay': 2500, 'fake-late-out': 900 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(3500);
  const bundle = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(name)).click(), name);
  await bundle('Newsletters');
  await page.waitForTimeout(4500);
  await bundle('Work');
  await page.waitForTimeout(3500);
  await bundle('Newsletters');
  await page.waitForSelector('#gb-snap tr.zA');
  await page.waitForTimeout(400);
  for (const key of ['e', 'z']) {
    await page.keyboard.press(key);
    const kinds = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.matches?.('#gb-snap tr.zA') && /translateY/.test(JSON.stringify(a.effect.getKeyframes()))).map((a) => a.effect.composite));
    console.log(key, 'on the copy:', kinds.length, 'rows glide,', [...new Set(kinds)].join());
    if (!kinds.length) fails.push(`${key} on the copy: no row glides`);
    if (kinds.some((k) => k !== 'replace')) fails.push(`${key} on the copy: glides that stop while Gmail is busy`);
    await page.waitForTimeout(350);
  }
  await page.close();
}
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
