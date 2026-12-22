// Right split, reading: e, ↓, and the next email read once Gmail offers its Undo
// (~1s later, in a toast we don't watch): that offer was taken for the email
// just read, and the bundle came back one short (QA 2026-12-22, Q216).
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
const clickRow = async n => page.mouse.click(...await page.evaluate(n => { const b = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[n].querySelector('[name]').getBoundingClientRect(); return [b.left + 5, b.top + b.height / 2]; }, n));
await page.keyboard.press('e'); await page.waitForTimeout(200);
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(1600);
await clickRow(4); await page.waitForTimeout(700);
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(1500);
// Another bundle and back: its copy shows the list as we know it, until Gmail's is in.
const bundle = (n) => page.evaluate(n => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => (b.title || b.getAttribute('aria-label') || b.textContent).includes(n)); b.click(); }, n);
await bundle('Work'); await page.waitForTimeout(3500);
await bundle('Newsletters'); await page.waitForTimeout(500);
const copy = await page.evaluate(() => document.getElementById('gb-snap') && [...document.querySelectorAll('#gb-snap tr.zA [name]')].map(n => n.getAttribute('name')));
console.log('the copy, coming back', JSON.stringify(copy));
const want = names.filter((_, i) => i !== 1);
if (!copy) console.log('FAIL no copy of the list');
else if (copy.join() !== want.join()) console.log(`FAIL the copy leaves out ${want.filter(n => !copy.includes(n))}`);
console.log('errors', errs);
await ctx.close();
