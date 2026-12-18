// e, e, e about 0.2s apart: each archives one more row (QA Q16, live
// 2026-12-18: 3 presses archived 2). Gmail keeps the row it is archiving
// ticked until it goes (~0.4s live); the next e read that tick as rows the
// user had ticked and left the key to Gmail, which archived nothing
// ("No conversations selected"). Then (live 1.0.235): Gmail runs keys a
// little late (fake-async-keys), and the * n x e burst for the next row
// cleared its new tick too, so Gmail archived nothing and the row came back.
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
await page.evaluate(() => { localStorage.setItem('fake-archive-delay', '600'); localStorage.setItem('fake-async-keys', '1'); location.hash = '#inbox'; });
await page.waitForTimeout(1500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').length);
const n0 = await rows();
await page.evaluate(() => { window.__rm = []; window.__toast = ''; });
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('e');
  await page.waitForTimeout(200);
}
await page.waitForTimeout(2500);
const rm = await page.evaluate(() => window.__rm);
const toast = await page.evaluate(() => window.__toast);
const n1 = await rows();
console.log('rows', n0, '->', n1, 'archived', JSON.stringify(rm), 'toast', toast);
let fail = false;
if (new Set(rm).size !== 3 || rm.length !== 3) { fail = true; console.log('FAIL three e presses should archive three rows, one each'); }
if (/No conversations/.test(toast)) { fail = true; console.log('FAIL an e reached Gmail with nothing selected'); }
if (errs.length) { fail = true; console.log('FAIL page errors', errs); }
console.log(fail ? 'FAIL' : 'PASS');
await ctx.close();
process.exit(fail ? 1 : 0);
