// Gmail's sectioned inbox types (Important first...): #inbox shows sections,
// each with its first rows and its own pager ("1–3 of 3", then "1–10 of N").
// Read as a page of the inbox, the panel took the first section's 3 as the
// whole inbox: the total went to 3 and most bundles left the panel (live
// 2026-12-20). The sections must only add what they show, and Refresh must
// read the whole inbox from its search pages.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '20'); localStorage.setItem('fake-more-news', '20'); localStorage.setItem('gb-debug', '1'); });
const page = await ctx.newPage();
const errs = [], dbgs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (/scan|dropped|pruned/.test(m.text())) dbgs.push(m.text().slice(0, 140)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const panel = () => page.evaluate(() => {
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  return { sum: sr.querySelector('.sum')?.textContent?.trim() ?? '', buns: [...sr.querySelectorAll('.bun')].map((b) => b.textContent.trim().replace(/\s+/g, ' ')).sort().join(' | ') };
});
const open = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
// The whole inbox, read the plain way (26 conversations, two pages of 20).
await open('Work');
await page.waitForTimeout(2500);
await page.click('div[act="20"]');
await page.waitForTimeout(6000);
const base = await panel();
console.log('default inbox', JSON.stringify(base));
// Gmail's inbox type changed to Important first: Gmail shows its #inbox.
await page.evaluate(() => { localStorage.setItem('fake-sectioned', '1'); window.__routes = []; location.hash = '#inbox'; });
await page.waitForTimeout(3500);
const onInbox = await panel();
console.log('sectioned #inbox', JSON.stringify(onInbox));
if (onInbox.buns !== base.buns || onInbox.sum !== base.sum) console.log('FAIL the sectioned inbox changed the panel (it is not a page of the inbox)');
// Refresh from a bundle: the whole inbox again, from its search pages.
await open('Work');
await page.waitForTimeout(2500);
await page.evaluate(() => { window.__routes = []; });
await page.click('div[act="20"]');
await page.waitForTimeout(7000);
const after = await panel();
const routes = await page.evaluate(() => window.__routes);
console.log('after refresh', JSON.stringify(after), 'routes', JSON.stringify(routes));
if (after.buns !== base.buns || after.sum !== base.sum) console.log('FAIL Refresh with a sectioned inbox should count the whole inbox');
if (!routes.some((r) => /^#search\/in:inbox\/p2$/.test(r))) console.log('FAIL Refresh should read the inbox search pages when the inbox is sectioned');
if (!(await page.evaluate(() => decodeURIComponent(location.hash))).includes('work')) console.log('FAIL Refresh should end back on the bundle');
// The last inbox conversation leaves the inbox elsewhere (no row below it shows it went):
// a Refresh that reads every page must stop counting it.
await page.evaluate(() => { data.find((d) => d[0] === 'Digest 20')[5] = 1; });
await page.click('div[act="20"]');
await page.waitForTimeout(7000);
const gone = await panel();
console.log('after one left elsewhere', JSON.stringify(gone), dbgs.slice(-8));
if (!/Newsletters21/.test(gone.buns) || !/in 25$/.test(gone.sum)) console.log('FAIL a full Refresh should drop a conversation that is on no inbox page');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
