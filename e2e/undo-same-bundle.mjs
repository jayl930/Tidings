// z in a bundle searches it again under the same address with a '+' at its
// end. Clicking that bundle afterwards had Gmail search it once more, though
// it was on screen, and an email clicked next waited for that list (2026-12-22, Q183).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '16'); localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
const news = await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; });
const hash = () => page.evaluate(() => location.hash);
await page.mouse.click(...news);
await page.waitForTimeout(2500);
await page.keyboard.press('ArrowDown');
await page.keyboard.press('e');
await page.waitForTimeout(700);
await page.keyboard.press('z');
await page.waitForTimeout(4500);
const undone = await hash();
if (!undone.endsWith('+')) console.log('FAIL the undo did not search the bundle again: test out of date', undone);
await page.mouse.click(...news);
await page.waitForTimeout(150);
const after = await hash();
const row = await page.evaluate(() => { const r = [...document.querySelectorAll('div[role=main] tr.zA')].filter((r) => r.offsetParent)[4]; const b = r.querySelector('[name]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
await page.mouse.click(...row);
let opened = -1;
for (let i = 0; i < 40 && opened < 0; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => !!document.querySelector('h2.hP')?.offsetParent)) opened = (i + 1) * 100; }
console.log(JSON.stringify({ undone, after, opened }));
if (after !== undone) console.log('FAIL clicking the bundle on screen searched it again');
if (opened < 0 || opened > 800) console.log(`FAIL the email clicked next opened after ${opened}ms`);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
process.exit(0);
