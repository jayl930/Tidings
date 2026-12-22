// Two ticked rows with one between them, e, then z. The rows below glide down
// once, by what came back above each: one row for the row between, two for
// the rows under both. In Gmail's list each row back set its own motion over
// the last one's, so the rows under both jumped down a row first (QA Q151,
// live 2026-12-22); in the copy the row between came from two rows up.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const errs = [];
// Gmail puts the rows back in its list itself, or only the copy shows them back.
for (const own of [true, false]) {
  console.log(own ? '--- in Gmail list' : '--- in the copy');
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.evaluate((own) => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1200'); own ? localStorage.setItem('fake-undo-readd', '1') : localStorage.removeItem('fake-undo-readd'); localStorage.setItem('fake-undo-toast-late', '140'); }, own);
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3800);
  const names = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !r.hasAttribute('data-gb-out')).map((r) => r.querySelector('[name]')?.getAttribute('name')));
  const start = await names();
  const [, a, mid, b, under] = start;
  const tops = () => page.evaluate((ns) => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    return ns.map((n) => Math.round(rows.find((r) => r.querySelector('[name]')?.getAttribute('name') === n)?.getBoundingClientRect().top ?? -1));
  }, [mid, under]);
  const home = await tops();
  await page.evaluate((names) => {
    for (const r of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')) if (names.includes(r.querySelector('[name]').getAttribute('name'))) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
  }, [a, b]);
  await page.keyboard.press('e');
  await page.waitForTimeout(1600);
  const up = await tops();
  const rec = page.evaluate(([mid, under]) => new Promise((done) => {
    const f = []; const t0 = performance.now();
    const find = (n) => {
      const snap = document.getElementById('gb-snap');
      const pool = [...(snap ?? document.querySelector('div[role=main]:not(#gb-snap)')).querySelectorAll('tr.zA')];
      return pool.find((r) => r.querySelector('[name]')?.getAttribute('name') === n && r.getBoundingClientRect().height > 0);
    };
    const loop = () => {
      const t = [mid, under].map((n) => { const r = find(n); return r ? Math.round(r.getBoundingClientRect().top) : null; });
      f.push([Math.round(performance.now() - t0), ...t, !!document.getElementById('gb-snap')]);
      if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else done(f);
    };
    requestAnimationFrame(loop);
  }), [mid, under]);
  await page.keyboard.press('z');
  const f = await rec;
  { let p = ''; const o = []; for (const x of f) { const k = x.slice(1).join(' '); if (k !== p) o.push(x.join(' ')); p = k; } console.log(o.slice(0, 40).join('\n')); }
  console.log(JSON.stringify({ rows: [a, mid, b, under], home, up }));
  const row = home[1] - up[1] - (home[0] - up[0]);
  if (!(home[0] - up[0] > 20 && row > 20)) console.log('FAIL both rows should have left before z');
  [mid, under].forEach((n, i) => {
    const seen = f.filter((x) => x[i + 1] != null);
    let step = 0, lost = 0, peak = -Infinity;
    for (let k = 1; k < seen.length; k++) {
      // A late frame covers more of the glide: only a normal one tells a jump.
      if (seen[k][0] - seen[k - 1][0] < 40) step = Math.max(step, seen[k][i + 1] - seen[k - 1][i + 1]);
      peak = Math.max(peak, seen[k - 1][i + 1]);
      lost = Math.max(lost, peak - seen[k][i + 1]);
    }
    const way = home[i] - up[i];
    console.log(n, 'way', way, 'biggest step', step, 'back up', lost);
    if (step > way * 0.45) console.log(`FAIL ${n} jumped ${step}px of its ${way}px in one frame`);
    if (lost > 2) console.log(`FAIL ${n} went back up ${lost}px on the way`);
    if (Math.abs(seen.at(-1)[i + 1] - home[i]) > 2) console.log(`FAIL ${n} ended at ${seen.at(-1)[i + 1]}, not ${home[i]}`);
  });
  await page.close();
}
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
