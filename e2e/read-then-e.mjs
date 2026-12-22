// Right split, reading: ↓ and e right after it, the next email not in the pane
// yet (50ms, 0.3-0.7s live when Gmail has to fetch it). e is for that one: it
// did nothing, or went for the one on its way out (QA 2026-12-22, Q212). Two
// quick e's archive two.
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
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '8'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-nav-closes', '1'); localStorage.setItem('fake-click-empty', '1'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1500);
const look = () => page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null }; });
const check = async (what, gone, on) => {
  const s = await look();
  console.log(what, JSON.stringify(s));
  if (s.rows.join() !== names.filter(n => !gone.includes(n)).join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (s.cur !== on || s.pane !== on) console.log(`FAIL ${what}: the cursor is on ${s.cur} and the pane shows ${s.pane}, not ${on}`);
};
// names: 0, 1 (open), 2, 3 ...
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(30);
await page.keyboard.press('e'); await page.waitForTimeout(1500);
await check('down, e', [names[2]], names[3]);
await page.keyboard.press('e'); await page.waitForTimeout(40);
await page.keyboard.press('e'); await page.waitForTimeout(2000);
await check('e, e', [names[2], names[3], names[4]], names[5]);
// ↓ right after e: e stays with the email it was pressed on (live it took the next one), ↓ goes on from there.
await page.keyboard.press('ArrowUp'); await page.waitForTimeout(1000);
await page.keyboard.press('e'); await page.waitForTimeout(40);
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(1500);
await check('e, down', [names[1], names[2], names[3], names[4]], names[6]);
// A click on another row, and e before its email is in.
const clickRow = async n => page.mouse.click(...await page.evaluate(n => { const b = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[n].querySelector('[name]').getBoundingClientRect(); return [b.left + 5, b.top + b.height / 2]; }, n));
await clickRow(1); await page.waitForTimeout(30);
await page.keyboard.press('e'); await page.waitForTimeout(1500);
await check('click, e', [names[1], names[2], names[3], names[4], names[5]], names[6]);
// And ↓ right behind that e.
await clickRow(2); await page.waitForTimeout(20);
await page.keyboard.press('e'); await page.waitForTimeout(50);
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(1500);
await check('click, e, down', [names[1], names[2], names[3], names[4], names[5], names[7]], names[9]);
console.log('errors', errs);
await ctx.close();
