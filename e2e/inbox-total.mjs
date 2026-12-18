// Archiving in a bundle: the panel's inbox total goes down with it. Gmail's
// total is read on the inbox's own page, so it stayed one higher and the
// panel said "Counting 138 of 139 inbox emails. Refresh to count all." after
// every archive until the next inbox visit (live 2026-12-18, Q28). Undo puts
// the total back.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-page-size', '100'); localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-more-news', '3'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const foot = () => page.evaluate(() => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return (sr.querySelector('.sum')?.textContent ?? '') + ' | ' + (sr.querySelector('.coverage')?.textContent ?? 'no coverage'); });
const start = await foot();
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[1].querySelector('li.bqX.brq').dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.waitForTimeout(2000);
const archived = await foot();
await page.keyboard.press('z');
await page.waitForTimeout(2500);
const undone = await foot();
console.log('start', start, '/ archived', archived, '/ undone', undone);
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? s.match(/(\d+) in inbox/)?.[1] ?? NaN);
if (!start.includes('no coverage')) console.log('FAIL the panel counted only part of the inbox at the start');
if (!archived.includes('no coverage')) console.log('FAIL after an archive the panel says it counted only part of the inbox');
if (total(archived) !== total(start) - 1) console.log(`FAIL inbox total should go down by one: ${total(start)} -> ${total(archived)}`);
if (total(undone) !== total(start)) console.log(`FAIL Undo should put the total back: ${total(undone)}`);
console.log('errors', errs);
await ctx.close();
