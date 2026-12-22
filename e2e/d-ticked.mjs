// d on ticked rows: they slid out and came back 4s later, and nothing was
// deleted. The rows sliding out no longer counted as ticked when d was about to
// go to Gmail as # (2026-12-22, Q186). # itself always worked.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, split, ticks) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript((split) => {
    localStorage.setItem('fake-more-news', '16');
    if (split) { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); }
  }, split);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.mouse.click(...(await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; })));
  await page.waitForTimeout(2500);
  for (let i = 0; i < ticks; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(200);
    await page.keyboard.press('x');
    await page.waitForTimeout(200);
  }
  const want = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.querySelector('[role=checkbox][aria-checked=true]')).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()).join(' '));
  await page.keyboard.press('d');
  await page.waitForTimeout(5500);
  const got = await page.evaluate(() => ({
    gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean).join(' '),
    rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()),
  }));
  console.log(name, JSON.stringify({ want, gone: got.gone, rows: got.rows.length }));
  if (want.split(' ').length !== ticks) console.log(`FAIL ${name}: ${ticks} should be ticked, ticked: ${want}`);
  if (got.gone !== want) console.log(`FAIL ${name}: ${want} should be deleted, deleted: ${got.gone || 'nothing'}`);
  if (want.split(' ').some((id) => got.rows.includes(id))) console.log(`FAIL ${name}: a deleted email is back in the list`);
  await ctx.close();
}
await Promise.all([run('one ticked', false, 1), run('three ticked', false, 3), run('two ticked, right split', true, 2)]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
