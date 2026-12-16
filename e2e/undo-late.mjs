// z after Gmail's Undo toast has gone: Gmail undoes nothing, so the panel
// must not bring the conversation back either. It did (QA 2026-12-14, D31),
// and the mismatch then sent the conversation to the label fill.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => localStorage.setItem('fake-undo-ms', '1500'));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').length);
const count = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters'))?.querySelector('.c')?.textContent ?? null);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const n0 = await rows(), c0 = await count();
await page.evaluate(() => { window.__routes = []; });
await page.keyboard.press('#');
await page.waitForTimeout(2500); // the toast (1.5s here) is gone
const n1 = await rows(), c1 = await count();
const r1 = (await page.evaluate(() => window.__routes)).length;
await page.keyboard.press('z');
await page.waitForTimeout(4000);
const n2 = await rows(), c2 = await count();
const routes = await page.evaluate(() => window.__routes);
// The same from another list: the panel count of the bundle left behind.
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun').click()); // Home
await page.waitForTimeout(3800);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.keyboard.press('#');
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun').click());
await page.waitForTimeout(2500);
const c3 = await count();
await page.keyboard.press('z');
await page.waitForTimeout(2000);
const c4 = await count();
console.log(JSON.stringify({ n0, n1, n2, c0, c1, c2, c3, c4, routes }));
if (n1 !== n0 - 1) console.log('FAIL # did not delete the row');
if (n2 !== n1) console.log('FAIL a late z changed the list');
if (c2 !== c1) console.log('FAIL a late z brought the bundle count back, Gmail undid nothing');
if (routes.length !== r1) console.log('FAIL a late z searched the bundle again, Gmail undid nothing');
if (routes.some(r => /subject:/.test(r))) console.log('FAIL a late z sent the conversation to the label fill');
if (c4 !== c3) console.log(`FAIL a late z on Home put the bundle back in the panel (${c3} -> ${c4}), Gmail undid nothing`);
console.log('errors', errs);
await ctx.close();
