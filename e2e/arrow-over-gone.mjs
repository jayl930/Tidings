// With the focus on a row Gmail takes ↑ and ↓ itself, and its cursor stops on
// a row archived a moment ago, hidden by us but still in its list for 1-4s. e,
// then ↑ 0.8s later: the cursor was gone for a second and came back where it
// was (live 2026-12-22, Q246). It goes on to the row above.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(wait) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-row-arrows': 1, 'fake-split': 1, 'fake-keep-place': 1, 'fake-more-news': 9, 'fake-late-out': 2500 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  const look = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop();
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))) ?? null };
  });
  // Live the focus goes with Gmail's cursor.
  const focusCursor = () => page.evaluate(() => { const r = [...document.querySelectorAll('#tb tr.zA.btb')].find((x) => x.offsetParent); if (r) { r.tabIndex = -1; r.focus(); } });
  const { ids } = await look();
  for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); }
  await focusCursor();
  await page.keyboard.press('e');
  await page.waitForTimeout(wait);
  await focusCursor();
  const got = [];
  for (const k of ['ArrowUp', 'ArrowDown', 'ArrowDown']) { await page.keyboard.press(k); await page.waitForTimeout(150); got.push((await look()).cur); }
  const want = [ids[1], ids[3], ids[4]];
  console.log(wait, JSON.stringify({ ids: ids.slice(0, 5), got, want }));
  if (got.join() !== want.join()) console.log(`FAIL e, ${wait}ms, ↑ ↓ ↓: the cursor went to ${got}, not ${want}`);
  await ctx.close();
}
await Promise.all([run(300), run(800), run(1400)]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
