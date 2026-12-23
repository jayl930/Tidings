// e, z, and e and ↓ while reading: our motion is on screen before Gmail gets the key.
// Gmail has the page to itself for 0.1-0.4s over it, and given it first nothing
// moved for that long (QA 2026-12-22, Q276). And a key right behind, before
// that frame, does not overtake it: e, ↓ archives the email e was pressed on.
// node e2e/frame-before-gmail.mjs <extension dir> <fixture.html>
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
  for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 900, 'fake-undo-offer-ms': 300 })) localStorage.setItem(k, String(v));
  // A frame drawn since the last real key? Asked when a key gets as far as Gmail, which is busy with it for a while.
  let drawn = false;
  window.__first = {};
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    drawn = false;
    requestAnimationFrame(() => setTimeout(() => (drawn = true)));
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!['x', 'e', 'z', 'j'].includes(e.key)) return;
    window.__first[e.key] ??= drawn;
    for (const end = performance.now() + 100; performance.now() < end;);
  });
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const press = async (key, ms) => { await page.keyboard.press(key); await page.waitForTimeout(ms); };
const cursor = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA.btb')].find((r) => r.offsetParent)?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop());
const archived = () => page.evaluate(() => data.flatMap((d, i) => (d[5] ? [String(1000 + i)] : [])));
const first = async (what, keys) => {
  const got = await page.evaluate(() => window.__first);
  console.log(what, JSON.stringify(got));
  for (const k of keys) if (got[k] !== true) fails.push(`${what}: Gmail had ${k} before anything was on screen`);
  await page.evaluate(() => (window.__first = {}));
};
await press('ArrowDown', 400);
await page.evaluate(() => (window.__first = {}));
await press('e', 1600);
await first('e in the list', ['x']);
await press('z', 3500);
await first('z', ['z']);
await press('ArrowRight', 1200);
await page.evaluate(() => (window.__first = {}));
await press('ArrowDown', 1200);
await first('↓ while reading', ['j']);
await press('ArrowUp', 1200);
await press('e', 1600);
await first('e while reading', ['e']);
await press('z', 3500);
await press('ArrowLeft', 1000);
// Both keys before a frame is drawn.
for (const reading of [false, true]) {
  if (reading) await press('ArrowRight', 1200);
  const on = await cursor(), was = await archived();
  await page.evaluate(() => { setTimeout(() => { for (const end = performance.now() + 150; performance.now() < end;); }, 20); });
  await page.waitForTimeout(25);
  await Promise.all([page.keyboard.press('e'), page.keyboard.press('ArrowDown')]);
  await page.waitForTimeout(2500);
  const out = (await archived()).filter((id) => !was.includes(id));
  console.log(reading ? 'reading' : 'list', 'e and ↓ at once on', on, '→ archived', out.join());
  if (out.join() !== on) fails.push(`e and ↓ at once: archived ${out.join() || 'nothing'}, not ${on}`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
