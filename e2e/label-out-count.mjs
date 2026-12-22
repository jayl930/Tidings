// Esc in the label picker after taking the bundle's own label off: the
// bundle's count in the panel goes down once. The row still fading out was
// counted again, and the panel went 65 → 64 → 65 → 64 in 0.3s (live
// 2026-12-22, Q159).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
let failed = false;
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '8'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
await page.evaluate(() => {
  const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.offsetParent);
  document.querySelectorAll('tr.zA.btb').forEach((r) => r.classList.remove('btb'));
  row.classList.add('btb'); row.tabIndex = -1; row.focus();
});
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) { console.log('FAIL l did not open the picker'); await ctx.close(); process.exit(1); }
for (let i = 0; i < p.findIndex((x) => x.includes('Newsletters')); i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await page.evaluate(() => {
  window.__c = [];
  const count = () => {
    const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.textContent.includes('Newsletters'));
    return b ? Number((b.textContent.match(/\d+\s*$/) ?? [''])[0]) : null;
  };
  const f = () => { const c = count(); if (window.__c.at(-1) !== c) window.__c.push(c); requestAnimationFrame(f); };
  f();
});
await page.keyboard.press('Escape');
// The list is read again while the row is still there (live: Gmail redraws around it).
for (let i = 0; i < 6; i++) { await page.waitForTimeout(80); await page.evaluate(() => { const m = document.querySelector('div[role=main]:not(#gb-snap)'); m.append(document.createComment('x')); m.toggleAttribute('data-x'); const t = m.querySelector('tr.zA:last-child'); t?.classList.toggle('x-nudge'); t?.append(document.createElement('i')); t?.lastElementChild.remove(); }); }
await page.waitForTimeout(2500);
const out = await page.evaluate(() => window.__c.splice(0));
console.log('count after the label came off:', out.join(' → '));
if (out.length !== 2 || out[1] !== out[0] - 1) { failed = true; console.log('FAIL the count must go down once, by one'); }
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(failed ? 1 : 0);
