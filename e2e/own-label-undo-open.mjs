// No split, an email open over a bundle's list: l takes the bundle's own label
// off, Esc, z (Gmail puts it back, the email stays open), then back to the list.
// Gmail showed its list from before the Undo, without the email; it was
// counted as archived and the bundle lost it until a Refresh (QA Q83, live
// 2026-12-19). Back on the list, the email must be in it and the count whole.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const logs = []; page.on('console', m => { if (/left the|undo:/.test(m.text())) logs.push(m.text().replace(/^\[gmail-bundles\] dbg \d+ /, '')); });
await page.addInitScript(() => { localStorage.setItem('gb-debug', '1'); localStorage.setItem('fake-full-open', '1'); localStorage.setItem('fake-back-stale', '1'); localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
const shownRow = (t) => page.evaluate((t) => { const r = [...document.querySelectorAll('div[role=main] tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t && x.offsetParent && +getComputedStyle(x).opacity > 0.5); return !!r; }, t);
const count = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters'))?.textContent.replace(/\D+/g, ' ').trim());
const openNow = () => page.evaluate(() => !!document.querySelector('#rd')?.offsetParent);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const before = await count();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
const target = await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb [name]')?.getAttribute('name'));
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
if (!(await openNow())) console.log('FAIL the email did not open');
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) console.log('FAIL l did not open the picker');
else {
  const ni = p.findIndex(x => x.includes('Newsletters'));
  for (let i = 0; i < ni; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  // Gmail's list behind the email drops the row with the label (live: it was gone after ←).
  await page.evaluate((t) => [...document.querySelectorAll('#tb tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t)?.remove(), target);
  const mid = await count();
  await page.keyboard.press('z');
  await page.waitForTimeout(1500);
  const stillOpen = await openNow();
  await page.keyboard.press('ArrowLeft');
  let back = -1;
  for (let t = 0; t < 4000; t += 100) { await page.waitForTimeout(100); if (await shownRow(target)) { back = t + 100; break; } }
  await page.waitForTimeout(2500);
  const after = await count();
  console.log(target, '| open after z', stillOpen, '| row in the list', back, 'ms after closing | count', before, '->', mid, '->', after, '|', JSON.stringify(logs));
  if (!stillOpen) console.log('FAIL the email closed before ← (test did not reach the case)');
  if (back < 0) console.log('FAIL back on the list, the email is not in it');
  else if (back > 2500) console.log(`FAIL the email came back into the list only ${back}ms after closing`);
  if (after !== before) console.log('FAIL the bundle count is', after, 'not', before);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
