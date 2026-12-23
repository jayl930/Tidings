// Right split: what lies over what while the panel folds and unfolds, frame by
// frame (all found in films, QA 2026-12-23):
// - opening: the panel's colour behind the sliding list stayed 60ms longer than
//   the slide and stood over the list's text (Q281);
// - the bundle picked is marked in the frame its list shows, not a fade later (Q282);
// - another bundle picked while reading: its copy slides out from under the
//   panel, not over the panel's rows (Q283);
// - closing: the rows of a narrow list have their new shape at once, the first
//   time at that width too (Q284).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 12, 'fake-narrow-rows': 1, 'fake-nav-closes': 1, 'fake-route-delay': 600 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const pick = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => `${b.title} ${b.getAttribute('aria-label') ?? ''} ${b.textContent}`.includes(name)).click(), name);
const watch = () => page.evaluate(() => {
  window.__w = [];
  window.__won = true;
  const t0 = performance.now(), panel = document.querySelector('gmail-bundles-panel');
  const slot = document.querySelector('.gmail-bundles-slot'), column = slot.nextElementSibling;
  const tick = () => {
    if (!window.__won) return;
    const snap = document.getElementById('gb-snap'), on = panel.shadowRoot.querySelector('.bun.on');
    const row = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find((r) => r.offsetParent), list = row?.closest('.ae4');
    window.__w.push({
      t: Math.round(performance.now() - t0),
      colour: !!slot.style.boxShadow,
      moving: column.getAnimations().some((a) => a.playState === 'running'),
      under: snap ? Math.round(slot.getBoundingClientRect().right - snap.getBoundingClientRect().left) : 0,
      on: on ? `${on.title || on.textContent} ${getComputedStyle(on).backgroundColor}` : '',
      shape: row ? `${list.offsetWidth} ${row.offsetHeight}` : '',
    });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const seen = () => page.evaluate(() => { window.__won = false; return window.__w; });
const says = [];

await pick('Newsletters');
await page.waitForTimeout(3000);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
await watch();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
let f = await seen();
if (!f.some((x) => x.colour)) says.push('open: the panel did not fold: the test proves nothing');
const over = f.filter((x) => x.colour && !x.moving);
console.log('open: frames with the panel’s colour', f.filter((x) => x.colour).length, 'of them with the list at rest', over.length);
if (over.length) says.push(`open: the panel's colour stood over the list for ${over.length} frames`);

await watch();
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1200);
f = await seen();
const shapes = [...new Set(f.map((x) => x.shape).filter(Boolean))];
console.log('close: list width and row height', JSON.stringify(shapes));
if (shapes.length !== 2) says.push(`close: the rows changed shape after the list its width: ${shapes.join(' → ')}`);

await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
await watch();
await pick('Work');
await page.waitForTimeout(1500);
f = await seen();
const up = f.filter((x) => x.under > 1), marks = [...new Set(f.map((x) => x.on).filter((x) => x.includes('Work')))];
console.log('another bundle: frames with its list over the panel', up.length, 'its mark', JSON.stringify(marks));
if (up.length) says.push(`another bundle: its list stood ${up[0].under}px over the panel, ${up.length} frames`);

await page.waitForTimeout(1000);
await watch();
await pick('Newsletters');
await page.waitForTimeout(800);
f = await seen();
const colours = [...new Set(f.map((x) => x.on).filter((x) => x.includes('Newsletters')))];
console.log('bundle: its mark', JSON.stringify(colours));
if (colours.length !== 1) says.push(`bundle: its mark faded in behind the list, ${colours.length} colours`);
for (const s of says) console.log('FAIL', s);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
process.exit(0);
