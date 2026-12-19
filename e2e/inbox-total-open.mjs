// No split, an email open in a bundle: e archives it and goes back to the
// list. The panel's inbox total went down by two, and z put back only one
// (live 2026-12-19, Q65: 142 -> 140 -> 141).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)))
await page.addInitScript(() => { localStorage.setItem('fake-page-size', '100'); localStorage.setItem('fake-full-open', '1'); localStorage.setItem('fake-more-news', '4'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const foot = () => page.evaluate(() => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return (sr.querySelector('.sum')?.textContent ?? '') + ' | ' + (sr.querySelector('.coverage')?.textContent ?? 'no coverage'); });
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? s.match(/(\d+) in inbox/)?.[1] ?? NaN);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const start = await foot();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(700);
await page.keyboard.press('e');
await page.waitForTimeout(2500);
const archived = await foot();
await page.keyboard.press('z');
await page.waitForTimeout(3000);
const undone = await foot();
console.log('start', start, '/ archived', archived, '/ undone', undone);
if (total(archived) !== total(start) - 1) console.log(`FAIL inbox total should go down by one: ${total(start)} -> ${total(archived)}`);
if (total(undone) !== total(start)) console.log(`FAIL Undo should put the total back: ${total(start)} -> ${total(undone)}`);
for (const [n, s] of [['archived', archived], ['undone', undone]]) if (!s.includes('no coverage')) console.log(`FAIL ${n}: the panel says it counted only part of the inbox`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
