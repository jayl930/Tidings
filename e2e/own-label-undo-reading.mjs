// Right split, reading: l takes the bundle's own label off the open email,
// Esc, then z soon after. Gmail's toast for the label change was taken for an
// archive of the open email: when z's search swapped the pane within 2.5s,
// the email was counted as gone from the inbox. From then on the bundle no
// longer knew it: a second l + z left it out of the list (only Gmail's own
// redraw brought it back, late, with the cursor on the row below) and the
// bundle count was one short (QA Q82, live 2026-12-19).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const logs = []; page.on('console', m => { if (/left the inbox|undo:/.test(m.text())) logs.push(m.text().replace(/^\[gmail-bundles\] dbg \d+ /, '')); });
await page.addInitScript(() => { localStorage.setItem('gb-debug', '1'); localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
const shownRow = (t) => page.evaluate((t) => { const r = [...document.querySelectorAll('div[role=main] tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t && x.offsetParent && +getComputedStyle(x).opacity > 0.5); return !!r; }, t);
const count = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters'))?.textContent.replace(/\D+/g, ' ').trim());
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const before = await count();
const target = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); return rows[1].querySelector('[name]').getAttribute('name'); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1500);
for (const round of [1, 2, 3]) {
  logs.length = 0;
  await page.keyboard.press('l');
  let p = null;
  for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
  if (!p) { console.log(`FAIL round ${round}: l did not open the picker`); break; }
  const ni = p.findIndex(x => x.includes('Newsletters'));
  for (let i = 0; i < ni; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  const gone = !(await shownRow(target));
  await page.keyboard.press('z');
  let back = -1;
  for (let t = 0; t < 4000; t += 100) { await page.waitForTimeout(100); if (await shownRow(target)) { back = t + 100; break; } }
  await page.waitForTimeout(2500);
  console.log(`round ${round}:`, target, '| left the list', gone, '| row back after', back, 'ms |', JSON.stringify(logs));
  if (!gone) console.log(`FAIL round ${round}: the row did not leave when its label went`);
  if (back < 0) console.log(`FAIL round ${round}: the row did not come back into the list after z`);
  else if (back > 1500) console.log(`FAIL round ${round}: the row came back only after ${back}ms`);
  if (logs.some(l => /left the inbox/.test(l))) console.log(`FAIL round ${round}: the email was counted as gone from the inbox`);
}
// The panel folds to a rail while reading: read the count with the email closed.
await page.keyboard.press('Escape');
await page.waitForTimeout(1500);
const after = await count();
console.log('count', before, '->', after);
if (after !== before) console.log('FAIL the bundle count is', after, 'not', before);
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
