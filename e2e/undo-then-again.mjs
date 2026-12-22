// Right split, reading: e, z, and e again on the copy: the email goes for
// good, and reading goes on with the next one, as after any e. The pane
// closed (QA 2026-12-22, Q211).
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
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '7'); localStorage.setItem('fake-click-empty', '1'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-nav-closes', '1'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1500);
const check = async (what, gone, on) => {
  const end = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null }; });
  console.log(what, JSON.stringify(end));
  if (end.rows.join() !== names.filter(n => !gone.includes(n)).join()) console.log(`FAIL ${what}: the list has ${end.rows}`);
  if (end.cur !== on || end.pane !== on) console.log(`FAIL ${what}: the cursor is on ${end.cur} and the pane shows ${end.pane}, not ${on}`);
};
const press = async (k, ms) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
await press('e', 400); await press('z', 600); await press('e', 6000);
await check('e, z, e', [names[1]], names[2]);
// ↓ on the copy first: the one after it goes, the one back from Undo stays.
await press('e', 400); await press('z', 600); await press('ArrowDown', 400); await press('e', 6000);
await check('e, z, down, e', [names[1], names[3]], names[4]);
// Another email clicked on the copy, and e: that one goes, it came back as the open one.
await press('e', 400); await press('z', 500);
await page.mouse.click(...await page.evaluate(n => { const b = [...document.querySelectorAll('#gb-snap tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === n).querySelector('[name]').getBoundingClientRect(); return [b.left + 5, b.top + b.height / 2]; }, names[6]));
await page.waitForTimeout(60); await press('e', 6000);
await check('e, z, click, e', [names[1], names[3], names[6]], names[7]);
console.log('errors', errs);
await ctx.close();
