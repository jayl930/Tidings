// The wheel over the list while z's search runs (a copy stands in, ~2.5s
// live): Gmail's list under the copy scrolled, the copy stood still, and the
// list came back where it was, the scroll lost (live 2026-12-21, Q122). Now
// the copy scrolls with the wheel, and the list is where it was scrolled to.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 700 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/snapshot|undo/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.addInitScript((dbg) => { localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-inner-scroll', '420'); localStorage.setItem('fake-route-delay', '1500'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const scroller = () => page.evaluate(() => { const r = document.querySelector('div[role=main]:not(#gb-snap) tr.zA'); let e = r?.parentElement; while (e && e !== document.body && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)) e = e.parentElement; return e && e !== document.body ? e.scrollTop : null; });
const seen = (name) => page.evaluate((name) => { const snap = document.getElementById('gb-snap'); const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); const r = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === name); return { snap: !!snap, y: r ? Math.round(r.getBoundingClientRect().top) : null }; }, name);
// The cursor on the 2nd row, archived, then z.
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); document.activeElement?.blur(); });
const name = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[12]?.querySelector('[name]')?.getAttribute('name'));
await page.keyboard.press('e');
await page.waitForTimeout(900);
const before = await scroller();
const y0 = (await seen(name)).y;
await page.keyboard.press('z');
await page.waitForFunction(() => !!document.getElementById('gb-snap'), null, { timeout: 3000 }).catch(() => {});
await page.waitForTimeout(200);
const at = await page.evaluate(() => { const s = document.getElementById('gb-snap')?.getBoundingClientRect(); return s ? { x: s.left + s.width / 2, y: s.top + Math.min(200, s.height / 2) } : null; });
if (at) { await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, 150); }
await page.waitForTimeout(300);
const mid = await seen(name);
await page.waitForFunction(() => !document.getElementById('gb-snap'), null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1500);
const after = await scroller();
const end = await seen(name);
console.log(JSON.stringify({ before, name, y0, mid, after, end }));
if (!at || !mid.snap) console.log('FAIL no copy up while z searched');
// The row back from Undo stands above it again in the copy (one row lower), then the wheel's 150px up.
else if (mid.y === null || mid.y > y0 - 100) console.log(`FAIL the copy did not scroll with the wheel: ${name} at ${mid.y} (was ${y0})`);
if (after === null || Math.abs(after - (before + 150)) > 2) console.log(`FAIL the list should be scrolled to ${before + 150} after the Undo, it is at ${after}`);
if (end.y === null || Math.abs(end.y - mid.y) > 2) console.log(`FAIL ${name} should stay where the copy showed it (${mid.y}) after the Undo, it is at ${end.y}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
