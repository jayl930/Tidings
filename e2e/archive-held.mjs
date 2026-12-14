// e (in the panel) on the next bundle while its rows are still the snapshot (Gmail takes
// ~1.3s to bring the list after an archive). The key used to be held, replayed
// while the first archive was still finishing, and dropped: nothing happened
// (QA 2026-12-13). Now the rows go at once and the archive runs when the list is in.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '1200'));
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
const before = await page.evaluate(() => location.hash);
await page.keyboard.press('e');
// Wait for the next bundle's snapshot.
let snap = false;
for (let i = 0; i < 60 && !snap; i++) {
  await page.waitForTimeout(25);
  snap = await page.evaluate((h) => location.hash !== h && !!document.querySelector('#gb-snap tr.zA') && !document.querySelector('div[role="main"]:not(#gb-snap) tr.zA'), before);
}
const second = await page.evaluate(() => decodeURIComponent(location.hash));
const secondRows = await page.evaluate(() => [...document.querySelectorAll('#gb-snap tr.zA')].map(r => r.querySelector('.bog')?.textContent));
console.log('next bundle', second, 'snapshot rows', JSON.stringify(secondRows), 'snapshot up', snap);
if (!snap) console.log('FAIL no snapshot of the next bundle to press e on');
await page.keyboard.press('e');
const t0 = Date.now();
await page.waitForTimeout(40);
const quick = await page.evaluate(() => ({ out: document.body.classList.contains('gb-arch-out'), note: [...document.querySelectorAll('#gb-arch-note')].pop()?.textContent ?? '' }));
await page.waitForTimeout(400);
const op = await page.evaluate(() => [...document.querySelectorAll('#gb-snap tr.zA, div[role="main"]:not(#gb-snap) tr.zA')].map(r => +getComputedStyle(r).opacity));
console.log('40ms after key', JSON.stringify(quick), '440ms row opacity', JSON.stringify(op));
if (!quick.out) console.log('FAIL rows did not start going when the key came');
if (op.some(o => o > 0.05)) console.log('FAIL rows still showing 440ms after the key');
// Rows must not come back before the archive takes them.
let back = null;
for (let i = 0; i < 120; i++) {
  await page.waitForTimeout(50);
  const s = await page.evaluate((h) => ({ hash: decodeURIComponent(location.hash), shown: [...document.querySelectorAll('div[role="main"]:not(#gb-snap) tr.zA')].filter(r => +getComputedStyle(r).opacity > 0.5).map(r => r.querySelector('.bog')?.textContent) }), second);
  if (s.hash === second && s.shown.some(x => secondRows.includes(x))) { back = { at: Date.now() - t0, ...s }; break; }
  if (s.hash !== second) break;
}
await page.waitForTimeout(3000);
const archived = await page.evaluate(() => data.filter((d) => d[5]).map((d) => d[1]));
const third = await page.evaluate(() => decodeURIComponent(location.hash));
console.log('archived', JSON.stringify(archived), 'now at', third);
if (back) console.log('FAIL the second bundle\'s rows showed again', JSON.stringify(back));
// The fixture's label search misses one Work mail (d[4]): Gmail's list, and so the archive, is the rest.
if (!archived.includes('Roadmap')) console.log('FAIL e on the second bundle did not archive it');
if (!quick.note.includes(second.includes('work') ? 'Work' : '?')) console.log('FAIL no note for the second bundle when the key came');
if (third === second) console.log('FAIL stayed on the second bundle');
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
