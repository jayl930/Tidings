// The label picker in a bundle, a while spent in it: taking the bundle's own
// label off slid the row out and the rows below closed up, then jumped back
// down a row and closed up again ("tick tick", Jay 2026-12-21, live on
// 1.0.359). The picker took every key, so the list's drift check saw the
// user as still for 3s and read the hidden row as mail Gmail had let go.
// The rows below must move up once, and never back down.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const [target, next] = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); return [rows[1], rows[2]].map(r => r.querySelector('[name]').getAttribute('name')); });
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) console.log('FAIL l did not open the picker');
else {
  const wi = p.findIndex(x => x.includes('Work')); for (let i = 0; i < wi; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(400); const p2 = await pick(); console.log('items', JSON.stringify(p2)); const ni = p2.findIndex(x => x.includes('Newsletters')) - wi;
  for (let i = 0; i < Math.abs(ni); i++) await page.keyboard.press(ni < 0 ? 'ArrowUp' : 'ArrowDown');
  await page.keyboard.press('Enter');
  // A look at the list before closing: longer than the drift check's 3s.
  await page.waitForTimeout(3500);
  await page.evaluate((n) => {
    window.__s = []; const t0 = performance.now();
    const loop = () => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === n); window.__s.push([Math.round(performance.now() - t0), r ? Math.round(r.getBoundingClientRect().top) : null]); const m = [...document.querySelectorAll('body > div[role=menu]')].find(m => { const c = getComputedStyle(m); return m.getBoundingClientRect().height > 0 && c.opacity !== '0' && c.visibility !== 'hidden'; }); if (m) (window.__menu ??= []).push(Math.round(performance.now() - t0)); if (performance.now() - t0 < 2500) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, next);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2700);
  const s = (await page.evaluate(() => window.__s)).filter(([, y]) => y !== null);
  const tops = s.map(([, y]) => y);
  let back = 0;
  for (let i = 1; i < tops.length; i++) if (tops[i] > tops[i - 1] + 2) back = Math.max(back, tops[i] - tops[i - 1]);
  const moves = []; for (let i = 0; i < s.length; i++) if (!i || s[i][1] !== s[i - 1][1]) moves.push(s[i].join(':'));
  console.log('clicks', JSON.stringify(await page.evaluate(() => window.__labelClicks))); console.log(target, '-> next row', next, 'tops', moves.join(' '));
  if (back) console.log(`FAIL the row below jumped back down ${back}px and closed up again`);
  if (tops.length && tops[tops.length - 1] >= tops[0]) console.log('FAIL the rows below did not close up');
  const menu = await page.evaluate(() => window.__menu ?? []);
  if (menu.length) console.log('FAIL Gmail menu on screen', menu.length, 'frames from', menu[0], 'to', menu[menu.length - 1]);
  const clicks = await page.evaluate(() => window.__labelClicks ?? []);
  if (!clicks.includes('-Newsletters')) console.log('FAIL Newsletters was not taken off');
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
