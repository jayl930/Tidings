// A bundle scrolled down so the row Gmail's cursor is on is the first one in
// view; e archives it, z brings it back. The list is put back at the scroll it
// had after e, so the row that came back stood one row above the view: the
// cursor on a row nobody could see (no split, e on an open email then z,
// live 2026-12-20, Q94). Now the row that comes back is in view, at the top,
// in the copy and in Gmail's list after.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '60'); localStorage.setItem('fake-inner-scroll', '1'); localStorage.setItem('fake-keep-place', '1'); localStorage.setItem('fake-undo-readd', 'anchor'); localStorage.setItem('fake-route-delay', '1700'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.evaluate(() => {
  window.__rows = () => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  window.__sc = () => { let e = window.__rows()[0]?.parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e; e = e.parentElement; } return null; };
  window.__id = (r) => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? null;
});
// Row 10 the first row in view, Gmail's cursor on it.
const pick = await page.evaluate(() => {
  const rows = window.__rows(), sc = window.__sc();
  sc.scrollTop += rows[10].getBoundingClientRect().top - sc.getBoundingClientRect().top;
  rows.forEach(r => r.classList.remove('btb')); rows[10].classList.add('btb'); rows[10].focus();
  return { id: window.__id(rows[10]), top: Math.round(rows[10].getBoundingClientRect().top), scTop: Math.round(sc.getBoundingClientRect().top), scroll: sc.scrollTop };
});
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const rec = page.evaluate((id) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const snap = document.getElementById('gb-snap');
    const r = snap ? [...snap.querySelectorAll('tr.zA')].find(x => window.__id(x) === id) : window.__rows().find(x => window.__id(x) === id);
    f.push({ t: Math.round(performance.now() - t0), snap: !!snap, top: r ? Math.round(r.getBoundingClientRect().top) : null });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), pick.id);
await page.keyboard.press('z');
const f = await rec;
await page.waitForTimeout(500);
const end = await page.evaluate((id) => { const r = window.__rows().find(x => window.__id(x) === id); const sc = window.__sc(); return { top: r ? Math.round(r.getBoundingClientRect().top) : null, cursor: !!r?.classList.contains('btb'), scTop: Math.round(sc.getBoundingClientRect().top) }; }, pick.id);
const copy = f.filter(x => x.snap);
const hidden = f.filter(x => x.top !== null && x.top < pick.scTop - 1);
console.log(JSON.stringify({ pick, frames: f.length, copy: copy.length, hidden: hidden.length, firstHidden: hidden[0], end }));
if (pick.top !== pick.scTop) console.log('FAIL the row was not the first in view (test did not reach the case)');
if (!copy.length) console.log('FAIL no copy while the bundle searched again (test did not reach the case)');
if (hidden.length) console.log(`FAIL the row back from z stood above the view in ${hidden.length} frames (${hidden[0].top} vs ${pick.scTop})`);
if (end.top === null || end.top < end.scTop - 1) console.log(`FAIL after z the row back is out of view (${end.top} vs ${end.scTop})`);
if (!end.cursor) console.log('FAIL Gmail\'s cursor is not on the row back');
if (errs.length) console.log('FAIL errors', errs);
await ctx.close();
