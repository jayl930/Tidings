// The wheel over the list while Refresh reads the inbox: Gmail's list under
// the copy scrolled, the copy stood still for the whole read (~5s), and the
// list came back where it was, the scroll lost (live 2026-12-21, Q121). Now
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
if (process.env.DBGLOG) page.on('console', m => { if (/snapshot|refresh/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.addInitScript((dbg) => { localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-page-size', '20'); localStorage.setItem('fake-jk-frames', '1'); localStorage.setItem('fake-inner-scroll', '420'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
// Gmail's toolbar sits above the list's scroller, not in it (as in refresh-place).
await page.evaluate(() => { const b = document.querySelector('div[role=main] .G-Ni'); b.style.cssText = 'position:fixed;top:0;right:300px;z-index:99'; document.body.append(b); });
const scroller = () => page.evaluate(() => { const r = document.querySelector('div[role=main]:not(#gb-snap) tr.zA'); let e = r?.parentElement; while (e && e !== document.body && !(/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)) e = e.parentElement; return e && e !== document.body ? { top: e.scrollTop, max: e.scrollHeight - e.clientHeight } : null; });
// What the user sees of a row: the copy's while it is up.
const seen = (name) => page.evaluate((name) => { const snap = document.getElementById('gb-snap'); const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); const r = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === name); return { snap: !!snap, y: r ? Math.round(r.getBoundingClientRect().top) : null }; }, name);
const before = await scroller();
const name = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent)[12]?.querySelector('[name]')?.getAttribute('name'));
const y0 = (await seen(name)).y;
await page.click('div[act="20"]');
await page.waitForFunction(() => !!document.getElementById('gb-snap'), null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(300);
const list = await page.evaluate(() => { const s = document.getElementById('gb-snap').getBoundingClientRect(); return { x: s.left + s.width / 2, y: s.top + Math.min(200, s.height / 2) }; });
await page.mouse.move(list.x, list.y);
await page.mouse.wheel(0, 200);
await page.waitForTimeout(400);
const mid = await seen(name);
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing') && !document.getElementById('gb-snap'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1200);
const after = await scroller();
const end = await seen(name);
console.log(JSON.stringify({ before, name, y0, mid, after, end }));
if (!mid.snap) console.log('FAIL the copy was not up when the wheel turned (the read ended too soon)');
else if (Math.abs(y0 - 200 - mid.y) > 2) console.log(`FAIL the copy did not scroll with the wheel: ${name} at ${mid.y}, not ${y0 - 200}`);
if (!after || Math.abs(after.top - (before.top + 200)) > 2) console.log(`FAIL the list should be scrolled to ${before.top + 200} after Refresh, it is at ${after?.top}`);
if (end.y === null || Math.abs(end.y - (y0 - 200)) > 2) console.log(`FAIL ${name} should stand at ${y0 - 200} after Refresh, it is at ${end.y}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
