// e, and Gmail is slow to take the row away (~0.7s live, QA 2026-12-13):
// a row must show the cursor all that time, and an e pressed meanwhile
// archives the next row, alone (not the one still on its way out too).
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
await page.waitForTimeout(2000);
await page.evaluate(() => { localStorage.setItem('fake-archive-delay', '700'); location.hash = '#inbox'; });
await page.waitForTimeout(1500);
const ids = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')));
const before = await ids();
const cursor0 = await page.evaluate(() => [...document.querySelectorAll('tr.zA')].findIndex(r => r.classList.contains('btb')));
// Pre-paint sampler: is a row on screen showing the cursor?
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; const t0 = performance.now(); let f = 0;
  new ResizeObserver(() => {
    const vis = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA.btb')].some(r => r.offsetParent);
    window.__s.push([Math.round(performance.now() - t0), vis]);
  }).observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 1400) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
await page.keyboard.press('e');
await page.waitForTimeout(500);
const s = await page.evaluate(() => window.__s);
const gap = s.filter(([t, v]) => t > 420 && t < 680 && !v).length;
const looked = s.filter(([t]) => t > 420 && t < 680).length;
await page.keyboard.press('e');
await page.waitForTimeout(2500);
const rm = await page.evaluate(() => (window.__rm || []).map(i => '#thread-f:' + (1000 + i)));
const after = await ids();
console.log('cursor row', cursor0, 'rows', before.length, '->', after.length, 'frames 420-680ms without a cursor row', gap, 'of', looked, 'archived', JSON.stringify(rm), 'expected', JSON.stringify(before.slice(cursor0, cursor0 + 2)));
if (looked < 5) console.log('FAIL sampler saw too few frames');
if (gap) console.log('FAIL no row showed the cursor while Gmail was taking the archived row away');
if (rm.length !== 2 || rm[0] !== before[cursor0] || rm[1] !== before[cursor0 + 1]) console.log('FAIL the second e did not archive the next row alone');
if (after.length !== before.length - 2) console.log('FAIL two rows should be gone');
console.log('errors', errs);
await ctx.close();
