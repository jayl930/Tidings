// z, then checkboxes clicked while its search still runs under a copy of the
// list: the tick showed only ~3.9s later, with Gmail's list (live 2026-12-22,
// Q170). It shows on the copy at once, and stays in Gmail's list. Keys and
// clicks keep their order: two ticked, then e, archives those two and not the
// row under the cursor. And Gmail's cursor goes to a row far down in one step.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(then) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 1400 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(then + ': ' + e));
  if (process.env.DBGLOG) page.on('console', m => { if (/copy|undo|snapshot|scan|replay|key/i.test(m.text())) console.log('   ', then, m.text().slice(0, 150)); });
  await page.addInitScript((dbg) => { for (const [k, v] of [['fake-box-click', '1'], ['fake-more-news', '14'], ['fake-route-delay', '1700'], ...(dbg ? [['gb-debug', '1']] : [])]) localStorage.setItem(k, v); }, !!process.env.DBGLOG);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.addStyleTag({ content: 'tr.zA [role=checkbox]{display:inline-block;width:18px;height:18px}' }); // the fixture's box has no size
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3800);
  const list = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel + ' tr.zA')].filter(r => r.offsetParent).map(r => ({ id: r.querySelector('[data-thread-id]').getAttribute('data-thread-id'), ticked: r.querySelector('[role=checkbox]').getAttribute('aria-checked') === 'true' && r.classList.contains('x7'), cur: r.classList.contains('btb') })), sel);
  const real = 'div[role=main]:not(#gb-snap)';
  const start = await list(real);
  await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[11].classList.add('btb'); document.activeElement?.blur(); });
  await page.keyboard.press('e');
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window.__keys = []));
  await page.keyboard.press('z');
  await page.waitForFunction(() => !!document.getElementById('gb-snap'), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(200);
  const want = [start[2].id, start[5].id];
  for (const id of want) {
    const at = await page.evaluate((id) => { const b = [...document.querySelectorAll('#gb-snap tr.zA')].find(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id') === id)?.querySelector('[role=checkbox]').getBoundingClientRect(); return b && { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, id);
    if (at) await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(80);
  }
  const copy = await list('#gb-snap');
  if (then === 'e') await page.keyboard.press('e');
  const up = await page.evaluate(() => !!document.getElementById('gb-snap'));
  // The first frame of Gmail's own list has them ticked too: no blink. Then 'e' has taken them out by then (Q254).
  const first = await page.evaluate(() => new Promise((done) => { const t0 = performance.now(); const f = () => { if (performance.now() - t0 > 15000) return done(null); if (document.getElementById('gb-snap')) return void requestAnimationFrame(f); done([...document.querySelectorAll('div[role=main] tr.zA.x7')].filter(r => r.offsetParent).length); }; f(); }));
  const ticks = then === 'e' ? 0 : 2;
  if (first !== ticks) console.log(`FAIL ${then}: ${first} ticked as Gmail's list took over, not ${ticks}`);
  await page.waitForTimeout(1500);
  const end = await list(real);
  const jk = (await page.evaluate(() => window.__keys ?? [])).filter(k => /^[jk]/.test(k)).length;
  const on = (l) => l.filter(r => r.ticked).map(r => r.id).join(' ');
  console.log(then, JSON.stringify({ start: start.length, up, copy: on(copy), end: on(end), left: end.length, jk }));
  if (!up || !copy.length) console.log(`FAIL ${then}: no copy up while z searched`);
  if (on(copy) !== want.join(' ')) console.log(`FAIL ${then}: the ticks do not show on the copy`);
  if (then === 'nothing') {
    if (on(end) !== want.join(' ')) console.log(`FAIL ${then}: Gmail's list should have the two ticked`);
    if (end.length !== start.length) console.log(`FAIL ${then}: ${end.length} rows after Undo, not ${start.length}`);
  } else if (end.length !== start.length - 2 || end.some(r => want.includes(r.id))) console.log(`FAIL ${then}: e should archive the two ticked only`);
  if (jk > 4) console.log(`FAIL ${then}: Gmail's cursor walked ${jk} rows`);
  await ctx.close();
}
await Promise.all([run('nothing'), run('e')]);
console.log('errors', JSON.stringify(errs));
