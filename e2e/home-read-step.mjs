// Home, right split, an email open: ↓ goes to the next email in Home's
// section order (homeStep sends Gmail as many j / k as that takes). It sent
// them with no motion: Gmail emptied the pane for ~50ms and the next email
// popped in (live 2026-12-21, Q144), where a bundle's email leaves and the
// next rises in. Home's ↓ has the same motion, in its own order.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-stars', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Home')).click());
await page.waitForTimeout(2500);
// Home's rows in the order shown (CSS order), and the email in the pane.
const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const pane = document.querySelector('div[role=main] .Nu.S3');
  return { names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.findIndex(r => r.classList.contains('btb')), shown: pane?.querySelector('h2.hP')?.textContent ?? null };
});
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const c = pane?.firstElementChild;
    const fz = document.querySelector('#gb-pane-freeze')?.firstElementChild;
    const el = !pane?.querySelector('h2.hP') && fz ? fz : c;
    const cs = el ? getComputedStyle(el) : null;
    const h2 = (!pane?.querySelector('h2.hP') && fz ? fz.querySelector('h2.hP') : pane?.querySelector('h2.hP'))?.textContent ?? '-';
    f.push({ t: Math.round(performance.now() - t0), h2, op: cs ? +(+cs.opacity).toFixed(2) : null });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

let s = await state();
await page.locator('div[role=main]:not(#gb-snap) tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
s = await state();
console.log('Home', JSON.stringify(s));
if (!s.shown || s.cur < 0 || s.names.length < 3) console.log('FAIL test did not open an email on Home', JSON.stringify(s));
const from = s.cur;
const p = sample(800);
await page.keyboard.press('ArrowDown');
const f = await p;
s = await state();
console.log('↓ frames', JSON.stringify(f.filter((x, i) => i === 0 || JSON.stringify({ ...x, t: 0 }) !== JSON.stringify({ ...f[i - 1], t: 0 }))).slice(0, 900));
if (s.cur !== from + 1 || s.shown !== s.names[from + 1]) console.log('FAIL ↓ on Home should open the next row shown', JSON.stringify({ from, cur: s.cur, shown: s.shown, want: s.names[from + 1] }));
if (f.some((x) => x.h2 === '-')) console.log('FAIL the pane went blank between the two emails');
if (!f.some((x) => x.h2 === s.names[from] && x.op !== null && x.op < 1)) console.log('FAIL the email did not fade out (no motion)');
if (!f.some((x) => x.h2 === s.names[from + 1] && x.op !== null && x.op < 1)) console.log('FAIL the next email did not come in with the motion');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
