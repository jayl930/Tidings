// The bundle header stands still while bundles change under it: no frame
// without it, and no fade restarting. Live (QA 2026-12-17, Dia), the title
// faded out and in again at every bundle switch, three times per Refresh and
// on Back from an email: its CSS fade restarted each time the header moved to
// its parking box and back. Checked per frame, just before paint.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => {
  // Gmail's toolbar, which the header sits on.
  const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t);
  // Like Gmail, the old list's container goes out of view while the next list
  // loads, by a change outside the part of the page the extension watches.
  const css = document.createElement('style'); document.head.append(css);
  addEventListener('hashchange', () => {
    const d = +localStorage.getItem('fake-route-delay') || 0; if (!d) return;
    css.textContent = 'div.col > [role=main] { display: none !important; }';
    setTimeout(() => { css.textContent = ''; }, d - 50);
  });
});
await page.waitForTimeout(2000);
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
// Visit each bundle once so each has a snapshot.
for (const n of ['Newsletters', 'Work', 'Receipts', 'Newsletters']) { await click(n); await page.waitForTimeout(3800); }
await page.evaluate(() => localStorage.setItem('fake-route-delay', '500'));
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const slot = document.querySelector('.gmail-bundles-header-slot');
    const sr = document.querySelector('gmail-bundles-header')?.shadowRoot;
    const h1 = sr?.querySelector('h1')?.textContent?.trim() ?? '';
    const shown = !!slot && slot.offsetHeight > 0 && !!h1;
    const anims = sr ? sr.getAnimations().length : 0;
    const op = sr?.querySelector('.bh') ? +getComputedStyle(sr.querySelector('.bh')).opacity : 0;
    const rows = document.querySelectorAll('#gb-snap tr.zA').length + [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && getComputedStyle(r).visibility !== 'hidden').length;
    window.__frames.push({ t: Math.round(performance.now()), shown, h1, anims, op, rows, hash: location.hash });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const framesSince = (t) => page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);
const now = () => page.evaluate(() => performance.now());
let fail = false;
const check = (label, fs) => {
  const gone = fs.filter((f) => !f.shown && f.rows);
  const fading = fs.filter((f) => f.shown && (f.anims || f.op < 0.99));
  console.log(label, 'frames', fs.length, 'header gone', gone.length, 'header fading', fading.length);
  if (gone.length) { fail = true; console.log('FAIL', label, ': rows without the header', JSON.stringify(gone.slice(0, 3))); }
  if (fading.length) { fail = true; console.log('FAIL', label, ': the header faded again', JSON.stringify(fading.slice(0, 3))); }
};

// 1. Clicks.
let t = await now();
await click('Work');
await page.waitForTimeout(1500);
await click('Receipts');
await page.waitForTimeout(1500);
check('clicks', await framesSince(t));

// 2. Arrow keys in the panel.
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
t = await now();
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(1500);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(1500);
check('arrows', await framesSince(t));

// 3. Refresh.
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
t = await now();
await page.keyboard.press('r');
await page.waitForTimeout(5000);
check('refresh', await framesSince(t));

console.log(fail ? 'header steady: problems above' : 'header steady ok');
console.log('errors', JSON.stringify(errs));
await ctx.close();
