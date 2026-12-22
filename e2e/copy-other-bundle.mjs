// z, d on the copy, then another bundle and e there, all before Gmail's list
// is in (~2.5s live): the d waited for its own list, and what was done on the
// next bundle's copy was thrown away with it. That email left the copy and
// came back, not archived (2026-12-22, Q196).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '20'); localStorage.setItem('fake-route-delay', '2200'); localStorage.setItem('fake-route-hold', '300'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(6500);
const open = name => page.evaluate(n => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const gone = () => page.evaluate(() => data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean));
// The email the user sees the cursor on.
const cur = () => page.evaluate(() => { const r = (document.getElementById('gb-snap') ?? document.querySelector('div[role=main]')).querySelector('tr.zA.btb'); return r ? +r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop() : null; });
await open('Work');
await page.waitForTimeout(5500);
await open('Newsletters');
await page.waitForTimeout(3500);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
const start = await gone();
await page.keyboard.press('e');
await page.waitForTimeout(700);
await page.keyboard.press('z');
await page.waitForTimeout(700);
const deleted = await cur();
await page.keyboard.press('d');
await page.waitForTimeout(500);
await open('Work');
await page.waitForTimeout(700);
const archived = await cur();
const copy = await page.evaluate(() => !!document.getElementById('gb-snap'));
await page.keyboard.press('e');
await page.waitForTimeout(12000);
const now = (await gone()).filter(x => !start.includes(x)).sort();
console.log('d on', deleted, '| e on', archived, 'on the copy', copy, '| gone', JSON.stringify(now));
if (!copy) console.log('FAIL the list was in already: the test proves nothing');
if (JSON.stringify(now) !== JSON.stringify([deleted, archived].sort())) console.log('FAIL not exactly these two are gone');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
