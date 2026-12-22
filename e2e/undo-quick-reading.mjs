// Right split, reading: e, then z before Gmail offers its Undo. e's toast came
// with the next email in the pane already, and the search after the Undo swaps
// the pane: that next email was counted as archived. Home and back, and the
// bundle's copy was one short, it faded in ~0.7s later (QA 2026-12-22, Q208).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot|key|left/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-nav-closes', '1'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const start = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
// Gmail touches its list as its Undo shows: the page is read with the toast up (live: a count 7ms after the row was back).
await page.evaluate(() => { const poke = () => { const m = document.querySelector('div[role=main]:not(#gb-snap)'); const x = document.createElement('div'); m.append(x); setTimeout(() => x.remove(), 30); }; const seen = new WeakSet(); setInterval(() => { const l = document.getElementById('link_undo'); if (l && !seen.has(l)) { seen.add(l); poke(); } }, 10); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1500);
await page.keyboard.press('e');
await page.waitForTimeout(500);
await page.keyboard.press('z');
await page.waitForTimeout(5000);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1500);
const press = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const first = [];
for (let i = 0; i < 2; i++) {
  await press('Home');
  await page.waitForTimeout(3000);
  await press('Newsletters');
  // The copy that shows until Gmail has the list.
  await page.waitForFunction(() => document.getElementById('gb-snap'), null, { timeout: 1500 }).catch(() => {});
  first.push(await page.evaluate(() => [...document.querySelectorAll('#gb-snap tr.zA')].map(r => r.querySelector('[name]')?.getAttribute('name'))));
  await page.waitForTimeout(3500);
}
console.log(JSON.stringify({ start, first }));
for (const f of first) if (f.length !== start.length) console.log(`FAIL back in the bundle, the copy has ${f.length} rows, not ${start.length}: missing ${start.filter(n => !f.includes(n))}`);
console.log('errors', errs);
await ctx.close();
