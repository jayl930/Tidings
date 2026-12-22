// l, a label, and the same on the next email: Gmail draws its list again ~0.9s
// after the first, the second picker open, and its row's tick can go with that.
// The label went on nothing, and the row that had left came back (2026-12-22, Q262).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-label-menu': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 600000, 'fake-label-out-ms': 900, 'fake-label-toast-ms': 250, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900, 'fake-undo-toast-late': 300 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
const see = () => page.evaluate(() => {
  const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset));
  const bun = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters'));
  return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), count: +(bun.textContent.match(/\d+/g) ?? []).pop(), open: !!document.querySelector('h2.hP')?.offsetParent };
});
const label = async (reading) => {
  await page.keyboard.press('l');
  await page.waitForTimeout(20);
  await page.keyboard.type('newsl', { delay: 15 });
  await page.waitForTimeout(reading);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(30);
  await page.keyboard.press('Escape');
};
const before = await see();
const at = before.ids.indexOf(before.cur);
await label(60);
await page.waitForTimeout(350);
await label(1000); // Gmail draws its list again with this picker open
await page.waitForTimeout(3500);
const after = await see();
const out = before.ids.slice(at, at + 2);
console.log(JSON.stringify({ out, cur: after.cur, n: [before.ids.length, after.ids.length], count: [before.count, after.count] }));
for (const id of out) if (after.ids.includes(id)) console.log(`FAIL ${id} is still in the list`);
if (after.cur !== before.ids[at + 2]) console.log(`FAIL the highlight is on ${after.cur}, not on ${before.ids[at + 2]}`);
if (after.count !== before.count - 2) console.log(`FAIL the panel counts ${after.count}, not ${before.count - 2}`);
console.log('errors', JSON.stringify(errs));
process.exit(0);
