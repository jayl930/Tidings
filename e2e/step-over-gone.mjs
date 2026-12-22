// Gmail at times keeps an archived row in its list until the list is loaded
// again (4 of 10 live, 2026-12-22, Q227). Its cursor stops there: ↑ opened
// the email archived a moment ago. The arrows step over it, reading and in
// the list, and it does not come back into view.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/key|left|row/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { for (const k of ['fake-split', 'fake-split-read', 'fake-keep-place', 'fake-nav-closes']) localStorage.setItem(k, '1'); localStorage.setItem('fake-more-news', '9'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-late-out', '600000'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const look = () => page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null, panel: document.activeElement?.tagName === 'GMAIL-BUNDLES-PANEL' }; });
const names = (await look()).rows;
const press = async (k, ms) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
const gone = [2];
const check = async (what, on, open) => {
  const s = await look();
  console.log(what, JSON.stringify(s));
  const want = names.filter((_, i) => !gone.includes(i));
  if (s.rows.join() !== want.join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (s.cur !== names[on]) console.log(`FAIL ${what}: the cursor is on ${s.cur}, not ${names[on]}`);
  if (s.pane !== (open ? names[on] : null)) console.log(`FAIL ${what}: the pane shows ${s.pane}`);
};
await press('ArrowDown', 200); await press('ArrowDown', 200);
await press('e', 1200);
await check('e on the 3rd row', 3, false);
await press('ArrowUp', 400);
await check('↑ in the list', 1, false);
await press('ArrowDown', 400);
await check('↓ in the list', 3, false);
await press('ArrowRight', 1200);
await press('ArrowUp', 1000);
await check('↑ reading', 1, true);
await press('ArrowDown', 1000);
await check('↓ reading', 3, true);
await page.waitForTimeout(18000);
await check('20s after e', 3, true);
// e on the email above the hidden row: Gmail's next one is that row (Q228).
gone.push(1);
await press('ArrowUp', 1000); await press('e', 1500);
await check('↑, e', 3, true);
console.log('errors', errs);
await ctx.close();
