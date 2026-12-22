// z right after e: Gmail offers its Undo only 0.8-1.8s after the e (live
// 2026-12-22, Q190), and a z before that was lost: the email stayed archived.
// And z while the e pressed on the copy (after another z) is still under way.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, { offer, steps, want, gone = [] }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript((offer) => {
    localStorage.setItem('fake-more-news', '16');
    localStorage.setItem('fake-route-delay', '900');
    localStorage.setItem('fake-undo-offer-ms', String(offer));
  }, offer);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(5500);
  await page.mouse.click(...(await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; })));
  await page.waitForTimeout(3500);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); }
  for (const [key, ms] of steps) {
    await page.keyboard.press(key);
    await page.waitForTimeout(ms);
  }
  await page.waitForTimeout(4500);
  const got = await page.evaluate(() => ({
    gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean),
    cursor: document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb [data-thread-id]')?.getAttribute('data-thread-id').split(':').pop(),
    copy: !!document.getElementById('gb-snap'),
  }));
  console.log(name, JSON.stringify(got));
  if (got.gone.join() !== gone.join()) console.log(`FAIL ${name}: archived should be "${gone}", is "${got.gone}"`);
  if (got.cursor !== want) console.log(`FAIL ${name}: the cursor should be on ${want}, is on ${got.cursor}`);
  if (got.copy) console.log(`FAIL ${name}: the copy is still up`);
  await ctx.close();
}
await Promise.all([
  run('e z 100ms', { offer: 1200, steps: [['e', 100], ['z', 0]], want: '1008' }),
  run('e z 600ms', { offer: 1500, steps: [['e', 600], ['z', 0]], want: '1008' }),
]);
await Promise.all([
  // The first e's Undo is on offer when the z after the second comes: it is not that one's.
  // (The fake's cursor goes to the first row after an archive.)
  run('e e z', { offer: 900, steps: [['e', 1400], ['e', 150], ['z', 0]], want: '1000', gone: [1008] }),
  // On the copy after a z: the e goes to Gmail once its list is in, and the z comes right then.
  run('e z e z on the copy', { offer: 400, steps: [['e', 900], ['z', 500], ['e', 700], ['z', 0]], want: '1008' }),
]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
