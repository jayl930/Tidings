// The bundle's last email archived (e): the next bundle opens. z goes back to
// the emptied bundle. The email came in on our copy, was gone for ~80ms when
// Gmail's list took over, then came in a second time (2026-12-22, Q194).
// And 3s after e: a label fill in the next bundle took Gmail's Undo, z did
// nothing and the email stayed archived (Q195).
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
await page.evaluate(() => { localStorage.setItem('fake-more-news', '20'); localStorage.setItem('fake-route-delay', '1000'); localStorage.setItem('fake-route-hold', '300'); });
await page.reload();
await page.waitForTimeout(5500);
const open = name => page.evaluate(n => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
// Every frame: the opacity of the conversation's row on screen (0: not there).
const record = id => page.evaluate(id => { const F = window.__f = []; const t0 = performance.now(); const go = window.__go = {}; const tick = () => { const r = [...(document.getElementById('gb-snap') ?? document).querySelectorAll('tr.zA')].find(r => r.offsetParent && !r.closest('.gb-row-ghost') && r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id') === id); let o = r ? 1 : 0; for (let n = r; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity; F.push([Math.round(performance.now() - t0), +o.toFixed(2)]); if (window.__go === go) requestAnimationFrame(tick) }; tick() }, id);
const judge = async what => {
  const f = await page.evaluate(() => { window.__go = null; return window.__f });
  const first = f.findIndex(x => x[1] > 0.9);
  const after = first < 0 ? [] : f.slice(first).filter(x => x[1] < 0.9);
  console.log(what, 'in at', first < 0 ? 'never' : f[first][0], '| frames', f.length, '| gone again', JSON.stringify(after.slice(0, 4)), after.length);
  if (first < 0) console.log('FAIL', what, 'the email never came back');
  if (after.length) console.log('FAIL', what, 'the email was gone again after it came back');
};
const cur = () => page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb [data-thread-id]')?.getAttribute('data-thread-id'));
const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
await open('Receipts');
await page.waitForTimeout(3000);
const id = await page.evaluate(() => document.querySelector('#tb tr.zA [data-thread-id]')?.getAttribute('data-thread-id'));
for (const look of [1500, 3000]) {
  await page.keyboard.press('e');
  await page.waitForTimeout(look);
  console.log('Receipts emptied of', id, '| now', await hash());
  if (/receipts/i.test(await hash())) console.log('FAIL e on the last email did not move on');
  await record(id);
  await page.keyboard.press('z');
  await page.waitForTimeout(3200);
  await judge(`z ${look}ms after e:`);
  if (!/receipts/i.test(await hash())) console.log('FAIL z did not go back to Receipts');
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
