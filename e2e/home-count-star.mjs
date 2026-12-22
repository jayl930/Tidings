// A star put on a mail in a bundle left Home's panel count as it was until
// Home was visited, then it jumped (live 2026-12-21, Q117). Home's count
// follows a star (on and off) at once now, without visiting Home. Live, a
// star taken off keeps its "Starred" label ~2s after it looks empty (Q125).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-stars', '1'); localStorage.setItem('fake-star-late-label', '1'); });
const homeCount = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel')?.shadowRoot?.querySelectorAll('.bun') ?? []][0]?.querySelector('.c')?.textContent.trim() ?? null);
const bun = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
const star = () => page.evaluate(() => document.querySelector('tr.zA td.apU .T-KT').dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
await bun('Home');
await page.waitForTimeout(2000);
const h0 = await homeCount();
await bun('Newsletters');
await page.waitForTimeout(2000);
const hash = await page.evaluate(() => decodeURIComponent(location.hash));
await star();
await page.waitForTimeout(800);
const h1 = await homeCount();
await page.waitForTimeout(2000); // the star's label says Starred by now
await star();
await page.waitForTimeout(800);
const h2 = await homeCount();
// On Home itself (live 2026-12-22, Q165): the row stays on screen, its count went only on Home's next visit.
await star();
await page.waitForTimeout(2800);
await bun('Home');
await page.waitForTimeout(2000);
const n = () => page.evaluate(() => [...document.querySelectorAll('#tb tr.zA')].filter((r) => r.offsetParent).length);
const g0 = await homeCount(), rows0 = await n();
await page.evaluate(() => [...document.querySelectorAll('#tb tr.zA')].find((r) => r.offsetParent && r.querySelector('.T-KT-Jp')).querySelector('td.apU .T-KT').dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.waitForTimeout(800);
const g1 = await homeCount(), rows1 = await n();
await bun('Newsletters');
await page.waitForTimeout(2000);
const g2 = await homeCount();
console.log('on Home', JSON.stringify({ count: g0, rows: rows0, unstarred: g1, rowsAfter: rows1, inABundle: g2 }));
if (rows1 !== rows0 || !+g0) console.log('FAIL test did not reach the case on Home');
if (+g1 !== +g0 - 1) console.log('FAIL Home count did not go down with the star taken off on Home');
if (+g2 !== +g1) console.log('FAIL Home count changed again on leaving Home');
console.log('Home count', JSON.stringify({ h0, starred: h1, unstarred: h2, on: hash }));
if (!h0 || !/Newsletters|newsletters/.test(hash)) console.log('FAIL test did not reach the case');
if (+h1 !== +h0 + 1) console.log('FAIL Home count did not go up with the star');
if (+h2 !== +h0) console.log('FAIL Home count did not go back when the star came off');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
