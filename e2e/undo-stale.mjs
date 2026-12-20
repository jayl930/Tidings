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
    f.push({ t: Math.round(performance.now() - t0), snap: !!snap, names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.find(r => r.classList.contains('btb'))?.querySelector('[name]')?.getAttribute('name'), ticked: rows.filter(r => r.querySelector('[role=checkbox]') && !/0, 0, 255/.test(getComputedStyle(r.querySelector('[role=checkbox]')).backgroundImage)).map(r => r.querySelector('[name]')?.getAttribute('name')) });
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

// 2. Gmail took the row out before the z, and on Undo puts it back itself,
// ticked, then takes it out again as it empties its selection (live
// 2026-12-19, Q92): the same, the row stays and the cursor is on it.
await page.evaluate(() => { localStorage.removeItem('fake-late-out'); localStorage.setItem('fake-undo-readd', 'flash'); });
const start2 = await real();
// e on the row the cursor is on (the one round 1 brought back).
await page.evaluate(() => { window.__outName = null; new MutationObserver((recs) => { for (const r of recs) if (!window.__outName && r.target.hasAttribute?.('data-gb-out')) window.__outName = r.target.querySelector('[name]')?.getAttribute('name'); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-gb-out'] }); });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const name2 = await page.evaluate(() => window.__outName);
const gone2 = !!name2 && !(await real()).names.includes(name2);
const rec2 = sample(4500);
await page.keyboard.press('z');
const f2 = await rec2;
await page.waitForTimeout(800);
const end2 = await real();
const missing2 = f2.filter((x) => x.t > 350 && !x.names.includes(name2)).map((x) => x.t);
console.log(JSON.stringify({ name2, gone2, missing2: missing2.length ? [missing2[0], missing2.at(-1), missing2.length] : 0, endCursor: end2.names[end2.cur], n: [start2.names.length, end2.names.length] }));
if (!gone2) console.log('FAIL round 2: e did not archive the row');
if (missing2.length) console.log(`FAIL round 2: the conversation Gmail put back left the screen again (${missing2[0]}-${missing2.at(-1)}ms, ${missing2.length} frames)`);
if (end2.names[end2.cur] !== name2) console.log(`FAIL round 2: Gmail's cursor is on ${end2.names[end2.cur]}, not on the conversation back`);
if (end2.names.length !== start2.names.length) console.log(`FAIL round 2: ${end2.names.length} rows, not ${start2.names.length}`);
const tick2 = f2.filter((x) => x.ticked.length).map((x) => x.t);
if (tick2.length) console.log(`FAIL round 2: the conversation back from Undo looked ticked or lost its box (${tick2[0]}-${tick2.at(-1)}ms, ${tick2.length} frames)`);

// 3. Gmail puts it back, ticks it a moment later and leaves it so, its cursor
// on the row below (live 1.0.322): the row comes back unticked, the cursor on it.
await page.evaluate(() => localStorage.setItem('fake-undo-readd', 'ticked'));
const start3 = await real();
await page.evaluate(() => { window.__outName = null; });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const name3 = await page.evaluate(() => window.__outName);
const rec3 = sample(4500);
await page.keyboard.press('z');
const f3 = await rec3;
const tick3 = f3.filter((x) => x.ticked.length).map((x) => x.t);
if (tick3.length) console.log(`FAIL round 3: the conversation back from Undo looked ticked or lost its box (${tick3[0]}-${tick3.at(-1)}ms, ${tick3.length} frames)`);
const end3 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none' && !r.hasAttribute('data-gb-out'));
  const r = rows.find(r => r.querySelector('[name]')?.getAttribute('name') === window.__outName);
  return { n: rows.length, cur: rows.find(r => r.classList.contains('btb'))?.querySelector('[name]')?.getAttribute('name'), ticked: !!r && (r.classList.contains('x7') || r.querySelector('[role=checkbox]')?.getAttribute('aria-checked') === 'true') };
});
console.log(JSON.stringify({ name3, end3, n: start3.names.length }));
if (end3.n !== start3.names.length) console.log(`FAIL round 3: ${end3.n} rows, not ${start3.names.length}`);
if (end3.ticked) console.log('FAIL round 3: the conversation back from Undo is still ticked');
if (end3.cur !== name3) console.log(`FAIL round 3: Gmail's cursor is on ${end3.cur}, not on the conversation back`);
// 4. The same on a slow network: Gmail's searched list came ~8s after the z
// (live 2026-12-20, Q101, 1.5s per request): the row stayed ticked under
// Gmail's bulk toolbar, the cursor not on it. The untick and the cursor wait
// for the list however late it comes.
await page.evaluate(() => localStorage.setItem('fake-route-delay', '9000'));
const start4 = await real();
await page.evaluate(() => { window.__outName = null; });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const name4 = await page.evaluate(() => window.__outName);
await page.keyboard.press('z');
await page.waitForTimeout(12500);
const end4 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none' && !r.hasAttribute('data-gb-out'));
  const r = rows.find(r => r.querySelector('[name]')?.getAttribute('name') === window.__outName);
  return { n: rows.length, cur: rows.find(r => r.classList.contains('btb'))?.querySelector('[name]')?.getAttribute('name'), ticked: !!r && (r.classList.contains('x7') || r.querySelector('[role=checkbox]')?.getAttribute('aria-checked') === 'true') };
});
console.log(JSON.stringify({ name4, end4, n: start4.names.length }));
if (end4.n !== start4.names.length) console.log(`FAIL round 4 (slow): ${end4.n} rows, not ${start4.names.length}`);
if (end4.ticked) console.log('FAIL round 4 (slow): the conversation back from Undo is still ticked');
if (end4.cur !== name4) console.log(`FAIL round 4 (slow): Gmail's cursor is on ${end4.cur}, not on the conversation back`);
console.log('errors', errs);
await ctx.close();
