import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// The welcome tab (closed by closeWelcome) is not one d opened.
const tabs = () => ctx.pages().filter((p) => !p.url().startsWith('https://get-tidings.vercel.app/')).length;
// Counted once the welcome tab is gone: it can still be a blank tab right after load.
await page.waitForTimeout(2000);
const tabs0 = tabs();
const panel = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent).join(' '));
console.log('start', await panel());
// 1) e on a row in the list archives just that row
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.keyboard.press('#');
await page.waitForTimeout(1200);
console.log('after e: rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)), await panel());
// 1b) d does the same as #, and never opens Gmail's compose tab
await page.keyboard.press('d');
await page.waitForTimeout(1200);
console.log('after d: rows', await page.evaluate(() => [...document.querySelectorAll('tr.zA')].map(r => r.querySelector('.bog').textContent)), await panel(), 'new tabs', tabs() - tabs0);
if (tabs() !== tabs0) console.log('FAIL: d opened a new tab');
// 2) Shift+D is gone (Jay 12-14): in the list it does nothing
const left = await page.evaluate(() => [...document.querySelectorAll('tr.zA')].length);
await page.keyboard.press('Shift+D');
await page.waitForTimeout(1200);
if (await page.evaluate(() => [...document.querySelectorAll('tr.zA')].length) !== left) console.log('FAIL Shift+D in the list changed the rows');
if (tabs() !== tabs0) console.log('FAIL: Shift+D opened a new tab');
// 3) from the panel: ← then d moves the bundle to Trash and moves on
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('d');
const samples = [];
for (let t = 0; t < 14; t++) { samples.push(await page.evaluate(() => [document.body.className.match(/gb-arch-\w+/g)?.join('+') ?? '-', getComputedStyle(document.querySelector('tr.zA') ?? document.body).opacity, !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.leaving')].join('/'))); await page.waitForTimeout(100); }
console.log('motion', samples.join(' '));
await page.waitForTimeout(1600);
console.log('after panel d: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel());
if (/Newsletters=/.test(await panel())) console.log('FAIL Newsletters still in the panel after d');
// 4) d again in the panel: the next bundle goes too
const before4 = await panel();
await page.keyboard.press('d');
await page.waitForTimeout(3500);
console.log('panel d again: hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel(), 'focus', await page.evaluate(() => document.activeElement.tagName));
if ((await panel()) === before4) console.log('FAIL d again in the panel trashed nothing');
if (tabs() !== tabs0) console.log('FAIL: d opened a new tab');
// 5) d in the panel on a bundle that still has rows (Jay 2026-12-17: nothing happened live;
// the list's d took the key before the panel saw it).
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('No label')).click());
await page.waitForTimeout(2500);
const workRows = await page.evaluate(() => document.querySelectorAll('div[role="main"]:not([id]) tr.zA').length);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('d');
await page.waitForTimeout(3500);
console.log('panel d on No label (' + workRows + ' rows): hash', await page.evaluate(() => decodeURIComponent(location.hash)), await panel());
if (!workRows) console.log('FAIL test setup: No label had no rows');
if (/No label=/.test(await panel())) console.log('FAIL d in the panel did not trash the No label bundle');
if (tabs() !== tabs0) console.log('FAIL: d opened a new tab');
console.log('errors', errs);
await ctx.close();
