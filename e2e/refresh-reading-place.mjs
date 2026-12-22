// Refresh while reading in the right split, the open email's row somewhere in
// a scrolled list: its row is found again with Gmail's own j, and Gmail
// scrolls the list after its cursor. The list came back up to ten rows off
// from where it was (live 2026-12-22, Q155). It stays where it was.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of [['fake-split', '1'], ['fake-nav-closes', '1'], ['fake-more-news', '60'], ['fake-page-size', '100'], ['fake-jk-jump', '1']]) localStorage.setItem(k, v); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => { window.__row = () => { const id = document.querySelector('.Nu.S3 h2.hP')?.dataset.threadPermId; return id ? [...document.querySelectorAll('div[role=main] tr.zA')].find((r) => r.offsetParent && !r.closest('#gb-snap') && r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === '#' + id) : null; }; });
// Row 30 near the list's top, then opened.
await page.evaluate(() => { const rows = [...document.querySelectorAll('#tb tr.zA')]; const r = rows[30], sc = r.closest('.Nu.tf'); rows.forEach((x) => x.classList.toggle('btb', x === r)); sc.scrollTop += r.getBoundingClientRect().top - sc.getBoundingClientRect().top - 90; document.activeElement?.blur(); });
await page.keyboard.press('o');
await page.waitForTimeout(1500);
// Gmail's toolbar sits above the list's scroller, not in it.
const box = await page.evaluate(() => { const b = [...document.querySelectorAll('div[act="20"]')].find(e => e.offsetParent && !e.closest('.G-atb')); Object.assign(b.style, { position: 'fixed', top: '0px', left: '700px', zIndex: '99' }); document.body.append(b); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.waitForTimeout(200);
const at = () => page.evaluate(() => { const r = window.__row(); return r ? { y: Math.round(r.getBoundingClientRect().top), top: Math.round(r.closest('.Nu.tf').scrollTop) } : null; });
const before = await at();
await page.evaluate(() => {
  window.__ys = []; const t0 = performance.now();
  const f = () => { if (!document.getElementById('gb-snap')) { const r = window.__row(); if (r) window.__ys.push([Math.round(performance.now() - t0), Math.round(r.getBoundingClientRect().top)]); } if (performance.now() - t0 < 8000) requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
await page.mouse.click(box.x, box.y);
await page.waitForTimeout(8500);
const after = await at();
const ys = await page.evaluate(() => window.__ys);
const off = before ? ys.filter(([, y]) => Math.abs(y - before.y) > 2) : [];
console.log('before', JSON.stringify(before), 'after', JSON.stringify(after), 'frames the row was elsewhere', off.length, 'of', ys.length, JSON.stringify(off.slice(0, 4)));
if (!before || before.top < 200) console.log('FAIL test setup: an email open in a scrolled list');
if (!after) console.log('FAIL the email is not open again after Refresh');
else if (Math.abs(after.y - before.y) > 2) console.log(`FAIL the open row stood at ${before.y}px, after Refresh it is at ${after.y}px`);
if (off.length) console.log('FAIL the list moved while the email opened again');
console.log('errors', JSON.stringify(errs));
await ctx.close();
