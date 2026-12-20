// Right split, reading a mail low in a bundle scrolled down: e archives it, z
// brings it back. While the bundle searches again the list is a copy, taken
// from the list as it stands beside the email. Its top was the scrolled
// table's, far above the screen: the copy drew rows over the bundle's header
// and the toolbar for ~3s (QA Q93, live 2026-12-20). Now, every frame, the
// copy starts no higher than the box the list scrolls in, and its rows stand
// where Gmail's stood before z. Live, that box starts under the bundle's
// header and the list toolbar (they stand over its top): the copy starts
// under the toolbar too, or its rows covered the toolbar.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-inner-scroll', '1'); localStorage.setItem('fake-route-delay', '1700'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const live = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const sc = window.__sc();
  const r = rows.find(x => x.classList.contains('btb')) ?? rows[0];
  const above = rows[rows.indexOf(r) - 1];
  return { above: above?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') ?? null, n: rows.length, scTop: sc ? Math.round(sc.getBoundingClientRect().top) : null, scroll: sc?.scrollTop ?? 0 };
});
// The box the list scrolls in (the split's own .Nu, inside the outer one).
const SC = `window.__sc = () => { let e = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent)?.parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e; e = e.parentElement; } return null; }`;
await page.evaluate(SC);
await page.evaluate(() => { const sc = window.__sc(); if (sc) sc.scrollTop = 400; });
// Gmail's list toolbar, over the top of the box the list scrolls in (as live).
await page.evaluate(() => {
  const r = window.__sc().getBoundingClientRect();
  const t = document.createElement('div');
  t.className = 'G-atb';
  t.setAttribute('gh', 'tm');
  t.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:38px;background:#fff;z-index:1`;
  document.querySelector('div[role=main]:not(#gb-snap)').prepend(t);
});
await page.waitForTimeout(300);
const pick = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const sc = window.__sc(), top = sc.getBoundingClientRect().top;
  const i = rows.findIndex(r => r.getBoundingClientRect().top > top + 60);
  rows.forEach(r => r.classList.remove('btb')); rows[i].classList.add('btb'); rows[i].focus();
  return i;
});
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const before = await live();
await page.keyboard.press('e');
await page.waitForTimeout(1500);
const barNow = await page.evaluate(() => { const r = document.querySelector('div[role=main]:not(#gb-snap) [gh=tm]').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.width)]; });
// Its bottom as it stands at z (the panel restyles Gmail's toolbar).
const barBottom = barNow[1];
before.atZ = await page.evaluate((id) => { window.__above = id; const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.offsetParent && x.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === id); return r ? Math.round(r.getBoundingClientRect().top) : null; }, before.above);
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__f = []; const t0 = performance.now(); let n = 0;
  const ro = new ResizeObserver(() => {
    const snap = document.getElementById('gb-snap');
    const sc = window.__sc();
    const a = snap && [...snap.querySelectorAll('tr.zA')].find(r => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === window.__above);
    window.__f.push({ a: a ? Math.round(a.getBoundingClientRect().top) : null, t: Math.round(performance.now() - t0), snap: snap ? Math.round(snap.getBoundingClientRect().top) : null, sc: sc ? Math.round(sc.getBoundingClientRect().top) : null });
  });
  ro.observe(probe);
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
  requestAnimationFrame(loop);
});
await page.keyboard.press('z');
await page.waitForTimeout(4000);
const f = await page.evaluate(() => window.__f);
const up = f.filter(x => x.snap !== null);
const high = up.filter(x => x.snap < barBottom - 1);
const off = up.filter(x => x.a !== null && Math.abs(x.a - before.atZ) > 1);
console.log(JSON.stringify({ barBottom, off: off.length, offFirst: off[0], pick, before, frames: f.length, copy: up.length, high: high.length, first: high[0] }));
if (!before.scroll) console.log('FAIL the list was not scrolled (test did not reach the case)');
if (barBottom <= before.scTop + 1) console.log('FAIL the toolbar did not stand over the list\'s box (test did not reach the case)');
if (!up.length) console.log('FAIL no list copy while the bundle searched again (test did not reach the case)');
if (high.length) console.log(`FAIL the copy started above the list in ${high.length} frames (${high[0].snap} vs ${barBottom}): over the toolbar`);
if (!before.above || !up.some(x => x.a !== null)) console.log('FAIL the row above the email was not in the copy');
if (off.length) console.log(`FAIL the row above the email moved in the copy in ${off.length} frames (${off[0].a} vs ${before.atZ})`);
if (errs.length) console.log('FAIL errors', errs);
await ctx.close();
