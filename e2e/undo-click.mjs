// A click on a row while z's search runs under a copy (~2.5s live): Gmail's
// rows are hidden under the copy and the click opened nothing (live
// 2026-12-21, Q123). The click is kept and made on Gmail's list once it is in.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/copy|undo|snapshot|scan/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '8'); localStorage.setItem('fake-route-delay', '1700'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const names = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
const shown = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
const start = await names();
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); document.activeElement?.blur(); });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
await page.keyboard.press('z');
await page.waitForFunction(() => !!document.getElementById('gb-snap'), null, { timeout: 3000 }).catch(() => {});
await page.waitForTimeout(200);
// The 5th row as the copy shows it (the subject cell, not the checkbox or the star).
const want = start[4];
const at = await page.evaluate((want) => { const s = document.getElementById('gb-snap'); const r = s && [...s.querySelectorAll('tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === want); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.left + b.width * 0.6, y: b.top + b.height / 2 }; }, want);
if (at) await page.mouse.click(at.x, at.y);
const during = await page.evaluate(() => !!document.getElementById('gb-snap'));
await page.waitForFunction(() => !document.getElementById('gb-snap'), null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1500);
const end = { names: await names(), shown: await shown() };
console.log(JSON.stringify({ want, clickedOnCopy: !!at && during, end }));
if (!at || !during) console.log('FAIL no copy up to click on while z searched');
if (end.shown !== want) console.log(`FAIL the click on ${want} made during the search should open it, the pane shows ${end.shown}`);
if (end.names.length !== start.length) console.log(`FAIL ${end.names.length} rows after Undo, not ${start.length}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
