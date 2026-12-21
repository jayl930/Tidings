// Gmail keeps the last email opened as its "current" one after we close it.
// Once the cursor had moved on, the label picker letting go of its row made
// Gmail focus that old row again: the list jumped to it, and the next l
// labelled it instead of the row under the cursor (QA Q138, live
// 2026-12-21). The list must stay put, with focus on the cursor row.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-stale-focus', '1'); localStorage.setItem('fake-more-news', '30'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const rowsJs = `[...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)`;
// Open a row far down the list, then close it.
const far = await page.evaluate((js) => { const rows = eval(js); const r = rows[rows.length - 2]; r.scrollIntoView({ block: 'center' }); return r.querySelector('[name]').getAttribute('name'); }, rowsJs);
const box = await page.evaluate((js) => { const r = eval(js).at(-2); const b = r.querySelector('[name]').getBoundingClientRect(); return [b.x + 5, b.y + b.height / 2]; }, rowsJs);
await page.mouse.click(box[0], box[1]);
await page.waitForTimeout(1200);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1200);
// The cursor moves up to the 2nd row, at the top of the list (as j/k do).
const target = await page.evaluate((js) => {
  const rows = eval(js);
  rows.forEach(r => r.classList.remove('btb'));
  rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus();
  rows[0].scrollIntoView({ block: 'start' });
  return rows[1].querySelector('[name]').getAttribute('name');
}, rowsJs);
const where = () => page.evaluate((js) => {
  const rows = eval(js); const top = rows[1].getBoundingClientRect().top;
  const a = document.activeElement?.closest?.('tr.zA');
  return { top: Math.round(top), focus: a?.querySelector('[name]')?.getAttribute('name') ?? document.activeElement?.tagName, open: !!document.querySelector('div[role=main] h2.hP')?.offsetParent };
}, rowsJs);
const before = await where();
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) console.log('FAIL l did not open the picker');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(1500);
const after = await where();
console.log('opened', far, 'cursor', target, 'before', JSON.stringify(before), 'after', JSON.stringify(after));
if (before.open) console.log('FAIL the email did not close');
if (Math.abs(after.top - before.top) > 2) console.log(`FAIL the list jumped ${after.top - before.top}px`);
if (after.focus !== target) console.log(`FAIL focus went to ${after.focus}, not the cursor row ${target}`);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
