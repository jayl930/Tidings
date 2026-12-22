// Right split, → and ← right after e or ↓ (QA 2026-12-22, Q217, Q221, Q222):
// e then → closed the email again unseen, or opened the one just archived;
// ↓ then ← while the next email was on its way went to the panel instead of
// closing it.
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
let names = (await look()).rows;
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
/** Keys with the ms after each; then the row (by its place now) the cursor is on, and whether it is open. */
const run = async (what, keys, gone, on, open) => {
  const names = (await look()).rows;
  for (const [k, ms] of keys) { await page.keyboard.press(k); await page.waitForTimeout(ms); }
  await page.waitForTimeout(1500);
  const s = await look();
  console.log(what, JSON.stringify(s));
  if (s.rows.join() !== names.filter((_, i) => !gone.includes(i)).join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (s.cur !== names[on]) console.log(`FAIL ${what}: the cursor is on ${s.cur}, not ${names[on]}`);
  if (s.pane !== (open ? names[on] : null)) console.log(`FAIL ${what}: the pane shows ${s.pane}, not ${open ? names[on] : 'nothing'}`);
  if (s.panel) console.log(`FAIL ${what}: the panel has the keys`);
};
await run('e, → 0.5s later', [['e', 500], ['ArrowRight', 0]], [1], 2, true);
await run('↓, ← at once', [['ArrowDown', 40], ['ArrowLeft', 0]], [], 2, false);
await run('e, → at once', [['e', 40], ['ArrowRight', 0]], [2], 3, true);
await run('e, ← at once', [['e', 40], ['ArrowLeft', 0]], [2], 3, false);
await run('e, ↓, → at once', [['e', 40], ['ArrowDown', 40], ['ArrowRight', 0]], [2], 4, true);
console.log('errors', errs);
await ctx.close();
