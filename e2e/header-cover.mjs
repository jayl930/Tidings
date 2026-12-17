// e in the panel clears a bundle: Gmail's toolbar is covered by a still copy
// of itself (#gb-lp-tb, role=main) while rows are ticked, and Gmail hides the
// old list as it leaves. The header must never sit in that copy: live (QA
// 12-17, Dia, 2 of 2) it did for one frame, 60px low.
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
  const t = document.createElement('div'); t.className = 'G-atb'; t.setAttribute('gh', 'tm'); t.style.height = '40px'; document.querySelector('[role=main]').prepend(t);
  const css = document.createElement('style'); document.head.append(css);
  addEventListener('hashchange', () => {
    const d = +localStorage.getItem('fake-route-delay') || 0; if (!d) return;
    css.textContent = 'div.col > [role=main] { display: none !important; }';
    setTimeout(() => { css.textContent = ''; }, d - 50);
  });
  // Gmail's own toolbar goes out of view for a moment while the copy covers it.
  new MutationObserver(() => {
    if (!document.getElementById('gb-lp-tb') || window.__hid) return;
    window.__hid = 1; t.style.display = 'none';
    setTimeout(() => { t.style.display = ''; }, 120);
  }).observe(document.body, { childList: true });
});
await page.waitForTimeout(2000);
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
for (const n of ['Newsletters', 'Work', 'Receipts']) { await click(n); await page.waitForTimeout(3800); }
await page.evaluate(() => localStorage.setItem('fake-route-delay', '500'));
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const slot = document.querySelector('.gmail-bundles-header-slot');
    window.__frames.push({ t: Math.round(performance.now()), inCover: !!slot?.closest('#gb-lp-tb'), cover: !!document.getElementById('gb-lp-tb'), top: slot ? Math.round(slot.getBoundingClientRect().top) : null, shown: !!slot && slot.offsetHeight > 0 });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
await page.keyboard.press('e');
await page.waitForTimeout(3000);
const fs2 = await page.evaluate(() => window.__frames);
const bad = fs2.filter((f) => f.inCover);
console.log('frames', fs2.length, 'cover frames', fs2.filter((f) => f.cover).length, 'header in the cover', bad.length, 'hash', await page.evaluate(() => decodeURIComponent(location.hash)));
if (!fs2.some((f) => f.cover)) console.log('note: no toolbar cover in this run');
if (bad.length) console.log('FAIL the header sat in the toolbar copy', JSON.stringify(bad.slice(0, 3)));
const gone = fs2.filter((f) => !f.shown);
console.log('frames without the header', gone.length);
if (gone.length) console.log('FAIL the header was gone', JSON.stringify(gone.slice(0, 3)));
console.log('errors', errs);
await ctx.close();
