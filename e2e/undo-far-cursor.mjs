// After z, Gmail's cursor goes to the row back under the copy of the list:
// more than a few rows away with a tick and untick (as live). Reading, the
// email there opened and was closed again as one Gmail opens by itself
// (Q226). And with a row still on its way out under the cursor (a label
// picked on the copy), the ↓'s after it went rows too far (QA 2026-12-22, Q225).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/key|left|open|undo|label|copy/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { for (const k of ['fake-split', 'fake-split-read', 'fake-keep-place', 'fake-nav-closes']) localStorage.setItem(k, '1'); localStorage.setItem('fake-more-news', '9'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-label-toast-ms', '250'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const look = () => page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null, panel: document.activeElement?.tagName === 'GMAIL-BUNDLES-PANEL' }; });
const names = (await look()).rows;
const press = async (k, ms) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
const check = async (what, gone, on, open) => {
  const s = await look();
  console.log(what, JSON.stringify(s));
  if (s.rows.join() !== names.filter((_, i) => !gone.includes(i)).join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (s.cur !== names[on]) console.log(`FAIL ${what}: the cursor is on ${s.cur}, not ${names[on]}`);
  if (s.pane !== (open ? names[on] : null)) console.log(`FAIL ${what}: the pane shows ${s.pane}, not ${open ? names[on] : 'nothing'}`);
};
for (let i = 0; i < 6; i++) await press('ArrowDown', 150);
await press('ArrowRight', 1200);
await press('e', 900); await press('z', 6000);
await check('reading: e, z on the 7th row', [], 6, true);
await press('ArrowLeft', 900);
await press('e', 100); await press('z', 500);
await press('l', 150); await page.keyboard.type('newsl', { delay: 20 }); await page.waitForTimeout(100);
await press('Enter', 100); await press('Escape', 300);
await press('ArrowDown', 100); await press('ArrowDown', 6500);
await check('e, z, l, ↓ ↓', [6], 9, false);
console.log('errors', errs);
await ctx.close();
