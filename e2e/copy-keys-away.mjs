// To another bundle and back within ~0.1s: the list is a copy until Gmail has
// it, and keys are kept for it (QA 2026-12-22). The copy was made anew once
// Gmail went there, its cursor back on the first row (Q220); → and ↓ kept
// were sent to the list before it, and an e was lost (Q219), or lost when the
// user went on to another bundle first (Q223).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/key|left|open|panel/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { for (const k of ['fake-split', 'fake-split-read', 'fake-keep-place', 'fake-nav-closes']) localStorage.setItem(k, '1'); localStorage.setItem('fake-more-news', '9'); localStorage.setItem('fake-route-delay', '1700'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const look = () => page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null, panel: document.activeElement?.tagName === 'GMAIL-BUNDLES-PANEL' }; });
const bundle = (n) => page.evaluate(n => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => (b.title || b.getAttribute('aria-label') || b.textContent).includes(n)); b.click(); }, n);
const away = async (ms = 100) => { await bundle('Work'); await page.waitForTimeout(ms); await bundle('Newsletters'); await page.waitForTimeout(300); };
/** The row with the cursor on the copy, or in Gmail's list. */
const seen = () => page.evaluate(() => [...(document.getElementById('gb-snap') ?? document).querySelectorAll('tr.zA.btb')].find(r => r.offsetParent)?.querySelector('[name]')?.getAttribute('name') ?? null);
const press = async (k, ms) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
const check = async (what, names, gone, on, open) => {
  const s = await look();
  console.log(what, JSON.stringify(s));
  if (s.rows.join() !== names.filter((_, i) => !gone.includes(i)).join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (on !== undefined && s.cur !== names[on]) console.log(`FAIL ${what}: the cursor is on ${s.cur}, not ${names[on]}`);
  if (on !== undefined && s.pane !== (open ? names[on] : null)) console.log(`FAIL ${what}: the pane shows ${s.pane}, not ${open ? names[on] : 'nothing'}`);
};
let names = (await look()).rows;
await away();
await press('ArrowDown', 60); await press('ArrowDown', 60);
for (const t of [100, 900, 1500]) { const c = await seen(); if (c !== names[2]) console.log(`FAIL the cursor went from ${names[2]} to ${c}`); await page.waitForTimeout(t); }
await page.waitForTimeout(2000);
await check('↓ ↓', names, [], 2, false);
await away();
await press('e', 80); await press('e', 80); await press('ArrowRight', 80); await press('ArrowDown', 6000);
await check('e e → ↓', names, [0, 1], 3, true);
await press('ArrowLeft', 800);
names = (await look()).rows;
await away();
await press('e', 100);
await bundle('Work'); await page.waitForTimeout(6000);
await bundle('Newsletters'); await page.waitForTimeout(4500);
await check('e, then on to another bundle', names, [0]);
console.log('errors', errs);
await ctx.close();
