// Gmail's Horizontal split, reading: e archives the open email, z brings it
// back. While the bundle searches again the list is a copy. The copy stood
// down to the bottom of the page: its rows ran on over the email below the
// list for the 2-3s of the search (live 2026-12-20, Q104). Now the copy ends
// where the list does, above the email, in every frame.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-h', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-route-delay', '1700'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === 'Newsletters').click());
await page.waitForTimeout(3800);
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const paneTop = () => page.evaluate(() => { const p = document.querySelector('div[role=main]:not([id]) .Nu.S3'); const r = p?.getBoundingClientRect(); return r && r.height > 0 ? Math.round(r.top) : null; });
const before = await paneTop();
await page.keyboard.press('e');
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__f = []; const t0 = performance.now(); let n = 0;
  const ro = new ResizeObserver(() => {
    const c = document.getElementById('gb-snap');
    const p = document.querySelector('div[role=main]:not([id]) .Nu.S3');
    const pr = p?.getBoundingClientRect();
    window.__f.push({ t: Math.round(performance.now() - t0), copy: c ? Math.round(c.getBoundingClientRect().bottom) : null, pane: pr && pr.height > 0 ? Math.round(pr.top) : null });
  });
  ro.observe(probe);
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
  requestAnimationFrame(loop);
});
await page.keyboard.press('z');
await page.waitForTimeout(4000);
const f = await page.evaluate(() => window.__f);
const copied = f.filter((x) => x.copy !== null);
const over = copied.filter((x) => x.pane !== null && x.copy > x.pane + 1);
console.log(JSON.stringify({ before, frames: f.length, copied: copied.length, over: over.length, first: over[0] }));
if (before === null) console.log('FAIL setup: no email open below the list');
if (!copied.length) console.log('FAIL no list copy while the bundle searched again (test did not reach the case)');
if (over.length) console.log(`FAIL the list copy ran over the email below in ${over.length} frames (copy bottom ${over[0].copy}, email top ${over[0].pane})`);
if (errs.length) console.log('FAIL errors', errs);
console.log('undo-split-h passed (unless FAIL above)');
await ctx.close();
