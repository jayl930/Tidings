// z after archiving a row (its hover Archive button) in a bundle scrolled down: Undo searches the bundle again, and the
// copy shown meanwhile started at the list's top, then Gmail's new list came
// at its top too: the list jumped back to the first row (live 2026-12-18, Q52).
// Now the copy shows where the list was, and Gmail's list is put there.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 560 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
// Once more with Gmail putting the row back by itself and taking it out again ~0.3s later, before its search is done:
// the copy went with it, and came again from the top of the list (live 2026-12-22, Q175).
for (const flash of [false, true]) {
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-more-news', '24'); localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-keep-place', '1'); localStorage.removeItem('fake-route-delay'); localStorage.removeItem('fake-undo-readd'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const scroller = `(() => { let e = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent)?.parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e; e = e.parentElement } return null })()`;
const top0 = await page.evaluate((s) => { const sc = eval(s); if (!sc) return -1; sc.scrollTop = 300; return sc.scrollTop; }, scroller);
await page.waitForTimeout(400);
// The first row well below the fold: its Archive button.
const name = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const r = rows.find(x => x.getBoundingClientRect().top > 200);
  // Gmail's cursor where you were reading, as live (not on the first row, out of view).
  rows.forEach(x => x.classList.remove('btb')); rows[rows.indexOf(r) + 1].classList.add('btb');
  return r.querySelector('[name]').getAttribute('name');
});
const yOf = (n) => page.evaluate((n) => { const snap = document.getElementById('gb-snap'); const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); const r = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === n); return r ? Math.round(r.getBoundingClientRect().top) : null; }, n);
const y0 = await yOf(name);
await page.evaluate((n) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent && r.querySelector('[name]')?.getAttribute('name') === n).querySelector('li.bqX.brq').dispatchEvent(new MouseEvent('click', { bubbles: true })), name);
await page.waitForTimeout(1500);
// Gmail takes a while to search again (the fake empties its list meanwhile, so only from now on).
await page.evaluate((flash) => { localStorage.setItem('fake-route-delay', '1200'); if (flash) for (const [k, v] of [['fake-undo-readd', 'flash'], ['fake-flash-ms', '350'], ['fake-route-hold', '500']]) localStorage.setItem(k, v); }, flash);
await page.keyboard.press('z');
const seen = [];
for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); seen.push(await yOf(name)); }
const top1 = await page.evaluate((s) => eval(s)?.scrollTop ?? -1, scroller);
const ys = seen.filter((y) => y !== null);
console.log(flash ? 'back by itself, then out' : 'plain', '| scrolled', top0, '| row', name, 'at', y0, '| after z', JSON.stringify([...new Set(ys)]), '| list scrolled', top1);
if (top0 < 300) console.log('FAIL the fake list did not scroll');
if (!ys.length) console.log('FAIL the conversation did not come back');
if (ys.some((y) => Math.abs(y - y0) > 2)) console.log(`FAIL the conversation came back at another place on screen (was ${y0})`);
if (Math.abs(top1 - top0) > 2) console.log(`FAIL the list did not stay where it was scrolled (${top0} -> ${top1})`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
