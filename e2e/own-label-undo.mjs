// The label picker in a bundle takes the bundle's own label off, the row
// leaves; z (Gmail's Undo) puts the label back. Gmail undid it, but the row
// never came back into the list until a Refresh (QA Q33, live 2026-12-18):
// the row was counted as archived and came back without its label.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
const shownRow = (t) => page.evaluate((t) => { const r = [...document.querySelectorAll('div[role=main] tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t && x.offsetParent && +getComputedStyle(x).opacity > 0.5); return !!r; }, t);
const count = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters'))?.textContent.replace(/\D+/g, ' ').trim());
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const before = await count();
// Twice on the same conversation: the second Undo's row stayed out of the list
// (live 2026-12-19: "already searched again for these", the first Undo's search).
for (const round of [1, 2]) {
const target = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); return rows[1].querySelector('[name]').getAttribute('name'); });
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) console.log(`FAIL round ${round}: l did not open the picker`);
else {
  const ni = p.findIndex(x => x.includes('Newsletters'));
  for (let i = 0; i < ni; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1800);
  const gone = !(await shownRow(target));
  const mid = await count();
  await page.keyboard.press('z');
  let back = -1;
  for (let t = 0; t < 3000; t += 100) { await page.waitForTimeout(100); if (await shownRow(target)) { back = t + 100; break; } }
  await page.waitForTimeout(1500);
  const after = await count();
  const undone = await page.evaluate(() => window.__labelUndone ?? []);
  console.log(`round ${round}:`, target, '| left the list', gone, '| Gmail undid', JSON.stringify(undone), '| row back after', back, 'ms | count', before, '->', mid, '->', after);
  if (!gone) console.log(`FAIL round ${round}: the row did not leave when its label went`);
  if (!undone.includes('Newsletters')) console.log(`FAIL round ${round}: Gmail did not undo (no Undo on offer?)`);
  if (back < 0) console.log(`FAIL round ${round}: the row did not come back into the list after z`);
  else if (back > 400) console.log(`FAIL round ${round}: the row came back only after ${back}ms, not at once`);
  if (after !== before) console.log(`FAIL round ${round}: the bundle count is`, after, 'not', before, 'after z');
}
await page.waitForTimeout(1500);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
