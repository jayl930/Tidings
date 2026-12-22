// The mouse on a row while a copy stands in for Gmail's list (~3s after a z):
// no row showed its Archive, Delete buttons, and a click where Archive sits
// opened the email (2026-12-22, Q185). They show, and act on that email.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
/** btn on the row two below the one back; then what else. */
async function run(name, { btn, keys = [], tickFirst = false, gone, cursor }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => {
    localStorage.setItem('fake-more-news', '16');
    localStorage.setItem('fake-row-buttons', '1');
    localStorage.setItem('fake-row-hover', '1');
    localStorage.setItem('fake-route-delay', '2200');
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(6500);
  await page.mouse.click(...(await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; })));
  await page.waitForTimeout(4500);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); }
  await page.keyboard.press('e');
  await page.waitForTimeout(1000);
  await page.keyboard.press('z');
  await page.waitForTimeout(450);
  const at = (id, sel) => page.evaluate(([id, sel]) => { const r = [...(document.getElementById('gb-snap')?.querySelectorAll('tr.zA') ?? [])].find((x) => x.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + id)); const b = r?.querySelector(sel)?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, shown: getComputedStyle(r.querySelector(sel)).visibility === 'visible' } : null; }, [id, sel]);
  if (tickFirst) await page.keyboard.press('x'); // the row back, under the cursor
  const b0 = await at(1010, btn);
  if (!b0) { console.log(`FAIL ${name}: no copy, or no button on it`); return ctx.close(); }
  await page.mouse.move(b0.x - 200, b0.y);
  await page.mouse.move(b0.x, b0.y, { steps: 3 });
  await page.waitForTimeout(60);
  const over = await at(1010, btn), other = await at(1009, btn);
  if (!over.shown || other.shown) console.log(`FAIL ${name}: the buttons should show on the row under the mouse only`, over.shown, other.shown);
  await page.mouse.click(b0.x, b0.y);
  await page.waitForTimeout(300);
  const left = !(await at(1010, btn));
  for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(100); }
  await page.waitForTimeout(6000);
  const got = await page.evaluate(() => {
    const main = document.querySelector('div[role=main]:not(#gb-snap)');
    const id = (r) => r?.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop();
    return { gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean).join(), cursor: id(main.querySelector('tr.zA.btb')), ticks: [...main.querySelectorAll('tr.zA')].filter((r) => r.querySelector('[role=checkbox][aria-checked=true]')).map(id).join(), open: !!document.querySelector('h2.hP')?.offsetParent };
  });
  console.log(name, JSON.stringify({ left, ...got }));
  if (!left) console.log(`FAIL ${name}: the row did not leave at once`);
  if (got.gone !== gone) console.log(`FAIL ${name}: archived or deleted should be "${gone}", is "${got.gone}"`);
  if (got.ticks !== (tickFirst ? '1008' : '')) console.log(`FAIL ${name}: ticked rows "${got.ticks}"`);
  if (cursor && got.cursor !== cursor) console.log(`FAIL ${name}: the cursor should be on ${cursor}, is on ${got.cursor}`);
  if (got.open) console.log(`FAIL ${name}: an email opened`);
  await ctx.close();
}
await Promise.all([run('Archive', { btn: 'li.brq', gone: '1010' }), run('Delete', { btn: 'li.bru', gone: '1010' })]);
await Promise.all([
  run('Archive, then z', { btn: 'li.brq', keys: ['z'], gone: '' }),
  run('Archive with another row ticked', { btn: 'li.brq', tickFirst: true, gone: '1010' }),
]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
