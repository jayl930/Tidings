// Right split, reading the LAST conversation of a long bundle: e archives it
// and Gmail shows another one; z brings it back. The cursor goes back with
// one j per row under the copy, and Gmail takes its j's a few at a time: the
// copy went away before the cursor got there, the email did not open again
// and the cursor stood on the last row out of sight below the list (live
// 2026-12-21, Q120: 53 j's, Null bundle). Now the email opens again and its
// row stays in sight.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot|key/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '40'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-jk-frames', 'slow'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
  const cur = rows.findIndex(r => r.classList.contains('btb'));
  const list = [...document.querySelectorAll('div[role=main] .Nu.tf')].find(l => l.offsetParent);
  const lb = list?.getBoundingClientRect(), rb = rows[cur]?.getBoundingClientRect();
  return { names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur, shown: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null, inSight: !!(lb && rb && rb.top >= lb.top - 1 && rb.bottom <= Math.min(lb.bottom, innerHeight) + 1), rowTop: rb ? Math.round(rb.top) : null, listBottom: lb ? Math.round(lb.bottom) : null };
});

const start = await state();
const last = start.names.length - 1;
const name = start.names[last];
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); const r = rows.at(-1); r.classList.add('btb'); r.scrollIntoView({ block: 'nearest' }); r.focus(); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1000);
const reading = await state();
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const after = await state();
await page.keyboard.press('z');
await page.waitForTimeout(5000);
const end = await state();
console.log(JSON.stringify({ rows: start.names.length, name, reading: reading.shown, after: { n: after.names.length, shown: after.shown }, end: { n: end.names.length, cur: end.cur, shown: end.shown, inSight: end.inSight, rowTop: end.rowTop, listBottom: end.listBottom } }));
if (reading.shown !== name) console.log('FAIL → did not open the last email');
if (after.names.includes(name)) console.log('FAIL e did not archive the open email');
if (end.names.length !== start.names.length) console.log(`FAIL ${end.names.length} rows after Undo, not ${start.names.length}`);
if (end.names[end.cur] !== name) console.log(`FAIL the cursor is on ${end.names[end.cur]}, not on the conversation back`);
if (end.shown !== name) console.log(`FAIL the pane shows ${end.shown}, not the email that came back`);
if (!end.inSight) console.log(`FAIL the cursor row is out of sight (top ${end.rowTop}, list bottom ${end.listBottom})`);
console.log('errors', errs);
await ctx.close();
