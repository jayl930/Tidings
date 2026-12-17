// e in the panel clears a bundle and moves on to the next one. Its Undo
// brought the bundle back in the panel, but the list, the highlight and the
// panel's cursor stayed on the next bundle (QA 2026-12-17, H1). Undo is the
// reverse: back on the cleared bundle, its rows on screen, the cursor on it.
// A row archived in the next bundle after the clear owns the Undo: then z
// stays where it is.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|key z|clear|archive|fill|toast/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
if (process.env.DBGLOG) { await page.evaluate(() => localStorage.setItem('gb-debug', '1')); await page.reload(); }
await page.waitForTimeout(2500);
const sr = 'gmail-bundles-panel';
const state = () => page.evaluate((sr) => {
  const root = document.querySelector(sr).shadowRoot;
  const name = (sel) => root.querySelector(sel)?.querySelector('.name')?.textContent ?? null;
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
  return { hash: decodeURIComponent(location.hash), on: name('.bun.on'), cur: name('.bun.cur'), rows: rows.length, names: [...root.querySelectorAll('.bun .name')].map(n => n.textContent) };
}, sr);
const open = (n) => page.evaluate(([sr, n]) => [...document.querySelector(sr).shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), [sr, n]);

// 1. e in the panel, then z.
await open('Acme');
await page.waitForTimeout(3800);
const before = await state();
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('e');
await page.waitForTimeout(2500);
const moved = await state();
await page.keyboard.press('z');
await page.waitForTimeout(400);
const soon = await state();
await page.waitForTimeout(3000);
const back = await state();
console.log(JSON.stringify({ before, moved, soon, back }));
if (moved.on === 'Acme') console.log('FAIL the clear did not move on');
if (back.on !== 'Acme' || !/acme/.test(back.hash)) console.log(`FAIL Undo left the view on ${back.on}`);
if (back.cur !== 'Acme') console.log(`FAIL the panel cursor stayed on ${back.cur}`);
if (back.rows !== before.rows) console.log(`FAIL ${back.rows} rows back, not ${before.rows}`);
if (soon.on !== 'Acme') console.log('FAIL the bundle was not back at once');

// 2. Clear again (the keyboard is still in the panel), then e on a row of the next bundle: z undoes that row, the view stays.
await page.waitForTimeout(3000);
await page.keyboard.press('e');
await page.waitForTimeout(2500);
const next = await state();
await page.waitForTimeout(3000);
await page.evaluate(() => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[0]; r?.focus(); });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
await page.keyboard.press('z');
await page.waitForTimeout(2500);
const stay = await state();
console.log(JSON.stringify({ next, stay }));
if (next.on === 'Acme') console.log('FAIL the second clear did not move on');
if (stay.on !== next.on) console.log(`FAIL z for a row went back to the cleared bundle (${stay.on}, was ${next.on})`);
console.log('errors', errs);
await ctx.close();
