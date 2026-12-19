// z before Gmail took the archived row out of a bundle's list (a search):
// Gmail still takes it out ~0.5s after the Undo, and it is back only when
// the list is searched again (live 2026-12-19, Q92: back ticked, gone ~2.3s,
// back again, the cursor on the row below). Now the row stays on screen
// throughout and Gmail's cursor ends on it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot|row/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-late-out', '1500'); });
if (process.env.DBGLOG) await page.evaluate(() => localStorage.setItem('gb-debug', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const snap = document.getElementById('gb-snap');
    const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
    f.push({ t: Math.round(performance.now() - t0), snap: !!snap, names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.find(r => r.classList.contains('btb'))?.querySelector('[name]')?.getAttribute('name') });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);
const real = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none' && !r.hasAttribute('data-gb-out'));
  return { names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.findIndex(r => r.classList.contains('btb')) };
});
const start = await real();
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('e');
await page.waitForTimeout(600);
// The row e took out: out of sight, still in Gmail's list.
const name = await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA[data-gb-out] [name]')?.getAttribute('name'));
const gone = !!name && !(await real()).names.includes(name);
const rec = sample(4500);
await page.keyboard.press('z');
const f = await rec;
await page.waitForTimeout(800);
const end = await real();
if (process.env.DBGLOG) { let p = ''; for (const x of f) { const k = (x.snap ? 'S ' : 'G ') + x.cur + ' ' + x.names.join(','); if (k !== p) console.log('   ', x.t, k); p = k; } }
const missing = f.filter((x) => x.t > 350 && !x.names.includes(name)).map((x) => x.t);
console.log(JSON.stringify({ name, gone, missing: missing.length ? [missing[0], missing.at(-1), missing.length] : 0, endCursor: end.names[end.cur], n: [start.names.length, end.names.length] }));
if (!gone) console.log('FAIL e did not take the row out of sight');
if (missing.length) console.log(`FAIL the conversation back from Undo left the screen again (${missing[0]}-${missing.at(-1)}ms, ${missing.length} frames)`);
if (end.names[end.cur] !== name) console.log(`FAIL Gmail's cursor is on ${end.names[end.cur]}, not on the conversation back`);
if (end.names.length !== start.names.length) console.log(`FAIL ${end.names.length} rows, not ${start.names.length}`);
console.log('errors', errs);
await ctx.close();
