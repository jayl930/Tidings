// z after e on a row in a bundle: Gmail's search list never shows the
// conversation again by itself, so the bundle searches again. It came back
// after ~1s with no motion, the list went blank while Gmail searched (the
// second time, from the '+' spelling: 2.0s live), and the cursor ended on the
// row below (QA 2026-12-17, E2 / D5). Now: back at once, in its place, sliding
// in as it slid out, the rows below making room, never a blank frame, no jump
// when Gmail's list replaces the copy, Gmail's cursor on it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// Gmail takes a while to search (1.7s live): the list is empty meanwhile.
await page.evaluate(() => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); });
if (process.env.DBGLOG) await page.evaluate(() => localStorage.setItem('gb-debug', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

// Pre-paint sampler: per frame, the rows on screen (the copy or Gmail's), each one's top and opacity.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const snap = document.getElementById('gb-snap');
    const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
    f.push({ t: Math.round(performance.now() - t0), snap: !!snap, rows: rows.map(r => ({ n: r.querySelector('[name]')?.getAttribute('name'), y: Math.round(r.getBoundingClientRect().top), o: +(+getComputedStyle(r).opacity).toFixed(2), c: r.classList.contains('btb') })) });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);
const real = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
  return { hash: location.hash, names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.findIndex(r => r.classList.contains('btb')) };
});

const start = await real();
const out = [];
for (const round of [1, 2]) {
  // The cursor on the second row, which e archives.
  await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
  const name = start.names[1];
  await page.keyboard.press('e');
  await page.waitForTimeout(1200);
  const gone = !(await real()).names.includes(name);
  const hashBefore = (await real()).hash;
  const rec = sample(2600);
  await page.keyboard.press('z');
  const f = await rec;
  await page.waitForTimeout(800);
  const end = await real();
  // When the conversation is first on screen again, how it moves, blank frames, the swap.
  const firstBack = f.find(x => x.rows.some(r => r.n === name));
  const blank = f.filter(x => !x.rows.length).map(x => x.t);
  const swap = f.findIndex((x, i) => i > 0 && f[i - 1].snap && !x.snap);
  const jump = swap > 0 ? Math.max(...f[swap].rows.map(r => { const p = f[swap - 1].rows.find(q => q.n === r.n); return p ? Math.abs(p.y - r.y) : 0; })) : 0;
  const backOps = f.map(x => x.rows.find(r => r.n === name)?.o).filter(o => o !== undefined);
  const below = f.map(x => x.rows.find(r => r.n === start.names[2])?.y).filter(y => y !== undefined);
  const cursorOnBack = firstBack?.rows.find(r => r.n === name)?.c;
  out.push({ round, gone, from: hashBefore.slice(-4), backAt: firstBack?.t, blank: blank.length, swapAt: swap > 0 ? f[swap].t : null, jump, fadeIn: [backOps[0], backOps.at(-1)], belowY: [below[0], below.at(-1)], cursorOnBack, endCursor: end.names[end.cur], n: end.names.length });
  if (!gone) console.log(`FAIL round ${round}: e did not archive the row`);
  if (!firstBack || firstBack.t > 250) console.log(`FAIL round ${round}: the conversation was not back at once (${firstBack?.t}ms)`);
  if (blank.length) console.log(`FAIL round ${round}: ${blank.length} frames with no rows`);
  if (jump > 1) console.log(`FAIL round ${round}: rows jumped ${jump}px when Gmail's list replaced the copy`);
  if (!(backOps[0] < 0.5 && backOps.at(-1) === 1)) console.log(`FAIL round ${round}: the conversation did not fade back in (${backOps[0]} -> ${backOps.at(-1)})`);
  if (!(below[0] < below.at(-1))) console.log(`FAIL round ${round}: the row below did not glide down to make room`);
  if (!cursorOnBack) console.log(`FAIL round ${round}: the copy's cursor is not on the conversation back`);
  // Gmail's own list shows with its cursor already on it (it sat on the first row for a frame, live 12-17).
  const twice = swap > 0 ? f.slice(swap).some(x => (x.rows.find(r => r.n === name)?.o ?? 1) < 1) : false;
  if (twice) console.log(`FAIL round ${round}: the row moved in a second time when Gmail's list came`);
  const swapCur = swap > 0 ? f[swap].rows.find(r => r.c)?.n : null;
  if (swap > 0 && swapCur !== name) console.log(`FAIL round ${round}: when Gmail's list came, its cursor was on ${swapCur} for a frame`);
  if (end.names[end.cur] !== name) console.log(`FAIL round ${round}: Gmail's cursor is on ${end.names[end.cur]}, not on the conversation back`);
  if (end.names.length !== start.names.length) console.log(`FAIL round ${round}: ${end.names.length} rows, not ${start.names.length}`);
}
console.log(JSON.stringify(out));
console.log('errors', errs);
await ctx.close();
