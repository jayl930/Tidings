// A bundle cleared (e on its last email): its row fades out of the panel and the rows below close up. z: they make
// room and it fades back in. All of it by motions the browser runs beside the page (opacity and transform only): a
// height closing stood still while Gmail had the page for the next bundle's list, and ended in a jump (QA 2026-12-23, Q290).
// node e2e/panel-close-up.mjs <extension dir> <fixture.html>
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
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const click = async (name) => {
  const at = await page.evaluate((n) => {
    const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.textContent.includes(n)).getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  }, name);
  await page.mouse.click(...at);
};
await click('Receipts');
await page.waitForTimeout(3500);
const watch = async (what, key) => {
  await page.evaluate(() => {
    const root = document.querySelector('gmail-bundles-panel').shadowRoot;
    window.__f = [];
    window.__moved = new Set();
    const t0 = performance.now();
    const look = () => {
      const rows = [...root.querySelectorAll('.bun')], below = rows.find((r) => /No label/.test(r.textContent)), it = rows.find((r) => /Receipts/.test(r.textContent));
      for (const r of [...rows, ...root.querySelectorAll('.sep')]) for (const a of r.getAnimations())
        for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p) && (a.effect.getTiming().duration > 170 || a.animationName)) window.__moved.add(p);
      window.__f.push([Math.round(performance.now() - t0), +below.getBoundingClientRect().top.toFixed(1), it ? +(+getComputedStyle(it).opacity).toFixed(2) : null]);
      if (performance.now() - t0 < 3000) requestAnimationFrame(look);
    };
    look();
  });
  await page.keyboard.press(key);
  await page.waitForTimeout(3200);
  const { f, moved } = await page.evaluate(() => ({ f: window.__f, moved: [...window.__moved] }));
  const ys = f.map((x) => x[1]), travel = Math.abs(ys.at(-1) - ys[0]);
  let step = 0, back = 0;
  const way = Math.sign(ys.at(-1) - ys[0]);
  for (let i = 1; i < ys.length; i++) {
    const d = (ys[i] - ys[i - 1]) * way;
    step = Math.max(step, d / Math.max(1, (f[i][0] - f[i - 1][0]) / 16.7));
    back = Math.max(back, -d);
  }
  const between = f.some((x) => x[2] !== null && x[2] > 0.05 && x[2] < 0.55);
  console.log(what, JSON.stringify({ travel, step: +step.toFixed(1), back, moved, fades: between }));
  if (Math.abs(travel - 35) > 1) fails.push(`${what}: the row below moved ${travel}px, not a row`);
  if (step > 17) fails.push(`${what}: it jumped ${step.toFixed(1)}px in a frame`);
  if (back > 1) fails.push(`${what}: it went ${back}px the other way`);
  if (!between) fails.push(`${what}: the bundle does not fade`);
  const slow = moved.filter((p) => !['opacity', 'transform'].includes(p));
  if (slow.length || !moved.includes('transform')) fails.push(`${what}: moved by ${moved.join()}: ${slow.length ? 'stands still while Gmail is busy' : 'no motion'}`);
};
await watch('cleared', 'e');
await watch('z', 'z');
console.log('errors', JSON.stringify(errs));
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
