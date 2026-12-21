// z after archiving a row low in a long bundle (over 50 rows) scrolled to its
// bottom: the copy shown while Undo searches again held only the first 50
// rows, so the rows below them (the one coming back too) were blank for the
// whole search, ~2.5s (live 2026-12-21, Q114: Null 54 rows, last row, e then z).
// The copy holds as many rows as Gmail's list page (100).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 560 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-more-news', '64'); localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-keep-place', '1'); localStorage.removeItem('fake-route-delay'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const scroller = `(() => { let e = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent)?.parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight) return e; e = e.parentElement } return null })()`;
const n0 = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).length);
const top0 = await page.evaluate((s) => { const sc = eval(s); if (!sc) return -1; sc.scrollTop = sc.scrollHeight; return sc.scrollTop; }, scroller);
await page.waitForTimeout(400);
// A row in view near the bottom, past the 50th.
const name = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const r = rows[rows.length - 2];
  rows.forEach(x => x.classList.remove('btb')); rows[rows.length - 1].classList.add('btb');
  return r.querySelector('[name]').getAttribute('name');
});
const look = (n) => page.evaluate((n) => {
  const snap = document.getElementById('gb-snap');
  const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const r = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === n);
  return { snap: !!snap, y: r ? Math.round(r.getBoundingClientRect().top) : null };
}, n);
const y0 = (await look(name)).y;
await page.evaluate((n) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent && r.querySelector('[name]')?.getAttribute('name') === n).querySelector('li.bqX.brq').dispatchEvent(new MouseEvent('click', { bubbles: true })), name);
await page.waitForTimeout(1500);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '1200'));
await page.keyboard.press('z');
const seen = [];
for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); seen.push(await look(name)); }
const inCopy = seen.filter((s) => s.snap);
console.log('rows', n0, '| scrolled', top0, '| row', name, 'at', y0, '| copy frames', inCopy.length, '| row in copy at', JSON.stringify([...new Set(inCopy.map((s) => s.y))]));
if (n0 <= 55) console.log('FAIL the fake bundle is not long enough');
if (!inCopy.length) console.log('FAIL no copy while Undo searched again');
if (inCopy.some((s) => s.y === null)) console.log('FAIL the copy left out the rows below the 50th (blank where the row comes back)');
const after = seen.filter((s) => !s.snap && s.y !== null).pop();
console.log('after the swap at', after?.y);
if (!after) console.log('FAIL the conversation did not come back');
// At the list's bottom the scroll can't stay put (a row less, then one more): the copy shows the row where Gmail's list then has it.
else if (inCopy.some((s) => s.y !== null && Math.abs(s.y - after.y) > 2)) console.log(`FAIL the row jumped when Gmail's list came (copy ${inCopy.find((s) => s.y !== null)?.y}, list ${after.y})`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
