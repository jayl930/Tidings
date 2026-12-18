// A row's Snooze button in a bundle, then a time in Gmail's snooze menu: Gmail
// kept the row on screen ~1.8s and then it popped out (QA Q31, live
// 2026-12-18). It must leave at once, as on Archive, and the rows below
// close up. "Pick date & time" only opens Gmail's dialog: the row stays.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-row-button-ms', '1800'); localStorage.setItem('fake-more-news', '3'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5).map(r => r.querySelector('[name]').getAttribute('name')));
const snoozeBtn = (name) => page.evaluate((name) => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.offsetParent && x.querySelector('[name]').getAttribute('name') === name); const b = r.querySelector('li.brv').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, name);
const before = await rows();
// Pick date & time: nothing leaves.
let b = await snoozeBtn(before[0]);
await page.mouse.click(b.x, b.y);
await page.waitForTimeout(300);
await page.click('#fake-snooze-pick');
await page.waitForTimeout(700);
const afterPick = await rows();
console.log('pick date & time:', before.length, '->', afterPick.length);
if (afterPick.length !== before.length) console.log('FAIL a row left on "Pick date & time"');
// A time: the row leaves at once.
const target = before[1];
b = await snoozeBtn(target);
await page.mouse.click(b.x, b.y);
await page.waitForTimeout(300);
await page.evaluate((t) => {
  window.__s = []; const t0 = performance.now();
  const loop = () => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t); window.__s.push([Math.round(performance.now() - t0), !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5]); if (performance.now() - t0 < 1500) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}, target);
await page.click('#fake-snooze-tomorrow');
await page.waitForTimeout(1700);
const s = await page.evaluate(() => window.__s);
const lastShown = Math.max(0, ...s.filter(([, v]) => v).map(([t]) => t));
const after = await rows();
console.log('snoozed', target, 'shown until', lastShown, 'ms | rows', before.length, '->', after.length, '| snoozed ids', await page.evaluate(() => JSON.stringify(window.__snoozed)));
if (lastShown > 350) console.log(`FAIL the snoozed row stayed on screen ${lastShown}ms`);
if (after.includes(target)) console.log('FAIL the snoozed row is still in the list');
await page.waitForTimeout(1500);
const settled = await rows();
if (settled.length !== before.length - 1) console.log('FAIL after Gmail took the row out, rows', settled.length, 'expected', before.length - 1);
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
