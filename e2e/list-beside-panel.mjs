// Right split: closing an email and going on to another bundle at once. No
// layer of ours (the list's copy, the toolbar's, the parked header) may stand
// over the panel, in any frame. They did, up to 200px, for up to the whole
// search (Jay 2026-12-23): placed by where the list was beside the folded
// panel, or midway in its unfolding.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const errs = [], says = [];

// fake-view-swap acts once per page load: a page for each way.
const run = async (name, close, flags = { 'fake-view-swap': 1 }) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript((flags) => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 12, 'fake-narrow-rows': 1, 'fake-nav-closes': 1, 'fake-route-delay': 600, ...flags })) localStorage.setItem(k, String(v)); }, flags);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.evaluate(() => {
    const t = document.createElement('div');
    t.className = 'G-atb';
    t.setAttribute('gh', 'tm');
    t.style.height = '40px';
    t.innerHTML = '<div class="G-tF">Select</div>';
    document.querySelector('[role=main]').prepend(t);
  });
  await page.waitForTimeout(4000);
  const pick = (n) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => `${b.title} ${b.getAttribute('aria-label') ?? ''} ${b.textContent}`.includes(n)).click(), n);
  for (const n of ['Newsletters', 'Work', 'Newsletters']) { await pick(n); await page.waitForTimeout(2000); }
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1300);
  // Read last in each frame: a ResizeObserver runs after the frame's other callbacks.
  await page.evaluate(() => {
    window.__over = [];
    window.__frames = window.__copies = 0;
    window.__folded = document.querySelector('.gmail-bundles-slot').offsetWidth;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    let flip = 0;
    new ResizeObserver(() => {
      window.__frames++;
      const edge = document.querySelector('.gmail-bundles-slot').getBoundingClientRect().right;
      for (const s of ['#gb-snap', '#gb-snap-tb', '.gmail-bundles-header-parking']) {
        const el = document.querySelector(s), r = el?.getBoundingClientRect();
        if (!r?.width || !r.height) continue;
        window.__copies++;
        if (Math.abs(r.left - edge) > 1.5) window.__over.push(`${s} ${Math.round(r.left - edge)}px`);
      }
    }).observe(probe);
    const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await close(page, pick);
  await page.waitForTimeout(1200);
  const w = await page.evaluate(() => ({ over: window.__over, frames: window.__frames, copies: window.__copies, folded: window.__folded, now: document.querySelector('.gmail-bundles-slot').offsetWidth }));
  console.log(name, JSON.stringify({ ...w, over: w.over.length, kinds: [...new Set(w.over)].slice(0, 6) }));
  if (!w.copies || w.folded >= w.now) says.push(`${name}: no copy, or the panel did not unfold: the test proves nothing`);
  if (w.over.length) says.push(`${name}: off the panel's edge in ${w.over.length} frames: ${[...new Set(w.over)].slice(0, 4).join(', ')}`);
  await page.close();
};

await run('← ← ↑', async (page) => {
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(800);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(500);
  await page.keyboard.press('ArrowUp');
});
await run('←, a bundle at once', async (page, pick) => {
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(60);
  await pick('Work');
});
await run('a bundle while reading', (page, pick) => pick('Work'));
// ↓ ↑ through the bundles with the email still open: the panel unfolds under a copy already up
// (live 2026-12-23 on 1.0.426, 7 of 7: 25-88ms at the folded panel's edge).
await run('↓ ↓ ↑ in the panel while reading', async (page) => {
  await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('[tabindex="0"]').focus());
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) { await page.keyboard.press(key); await page.waitForTimeout(400); }
}, {});
for (const s of says) console.log('FAIL', s);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
process.exit(0);
