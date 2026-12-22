// Esc in the label picker after taking the bundle's own label off: Gmail's
// label change blocks the page (~0.27s live). The row must already be on its
// way out then, not start once Gmail is done (live 2026-12-22, Q153: nothing
// moved for 0.38s). One row, and two ticked ones.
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

for (const many of [1, 2]) {
  const names = await page.evaluate((n) => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    rows.forEach((r) => r.classList.remove('btb'));
    rows[0].classList.add('btb'); rows[0].tabIndex = -1; rows[0].focus();
    if (n > 1) for (const r of rows.slice(0, n)) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
    return rows.slice(0, n).map((r) => r.querySelector('[name]').getAttribute('name'));
  }, many);
  await page.keyboard.press('l');
  let p = null;
  for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
  if (!p) { failed = true; console.log('FAIL l did not open the picker'); break; }
  for (let i = 0; i < p.findIndex((x) => x.includes('Newsletters')); i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.evaluate((ns) => {
    const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.offsetParent && r.querySelector('[name]').getAttribute('name') === ns[0]);
    const m = (window.__m = { esc: performance.now(), press: null, start: null });
    const seen = () => { const a = row.getAnimations({ subtree: true }).map((x) => x.startTime).filter((x) => x !== null); if (a.length && m.start === null) m.start = Math.min(...a); return m.start !== null; };
    // Gmail's own work on the label change: the page is busy. (Looked at first here: the fade can be over before the next frame.)
    window.addEventListener('mousedown', (e) => { if (m.press === null && e.target.closest?.('[role^="menuitem"]')) { seen(); m.press = performance.now(); while (performance.now() - m.press < 270); } }, { capture: true });
    const look = () => { if (!seen() && performance.now() - m.esc < 2000) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, names);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2500);
  const m = await page.evaluate(() => window.__m);
  const start = m.start === null ? null : Math.round(m.start - m.esc), press = m.press === null ? null : Math.round(m.press - m.esc);
  console.log(many, 'row(s):', names.join(', '), '| motion starts', start, 'ms after Esc, Gmail busy from', press);
  if (press === null) { failed = true; console.log('FAIL the label was not taken off (test set-up)'); }
  if (start === null) { failed = true; console.log('FAIL the row had no motion'); }
  else if (start > press) { failed = true; console.log('FAIL the row waited for Gmail before it moved'); }
  await page.waitForTimeout(1200);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(failed ? 1 : 0);
