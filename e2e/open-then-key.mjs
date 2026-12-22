// → on a row and a key before that email is in the pane (Gmail fetches it,
// 0.3-0.7s): e archives it and the next one opens, as after ↓ or a click. The
// pane was empty: the email came late and was closed unseen (2026-12-22, Q263).
// ← means close: nothing opens after it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(key, gap) {
  const name = `→ ${key} ${gap}ms`;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-open-fetch': 400, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 1700, 'fake-route-delay': 1700 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3800);
  for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
  const see = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent)?.querySelector('h2.hP')?.dataset.threadPermId?.split(':').pop() ?? null };
  });
  const before = await see(), at = before.ids.indexOf(before.cur);
  // Frames with an email to be seen in the pane.
  await page.evaluate(() => {
    window.__shown = 0;
    const f = () => { const h = document.querySelector('div[role=main] .Nu.S3 h2.hP'); if (h?.offsetParent && getComputedStyle(h).visibility !== 'hidden') window.__shown++; requestAnimationFrame(f); };
    f();
  });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(gap);
  await page.keyboard.press(key);
  await page.waitForTimeout(3000);
  const after = await see(), shown = await page.evaluate(() => window.__shown);
  console.log(name, JSON.stringify({ on: before.cur, cur: after.cur, pane: after.pane, there: after.ids.includes(before.cur) }));
  const next = before.ids[at + 1];
  if (key === 'e') {
    if (after.ids.includes(before.cur)) console.log(`FAIL ${name}: ${before.cur} was not archived`);
    if (!after.ids.includes(next)) console.log(`FAIL ${name}: ${next} went too`);
    if (after.pane !== next) console.log(`FAIL ${name}: the pane shows ${after.pane}, not ${next}`);
  } else {
    if (after.pane) console.log(`FAIL ${name}: ${after.pane} opened all the same`);
    if (shown) console.log(`FAIL ${name}: the email was to be seen for ${shown} frames`);
    if (after.cur !== before.cur) console.log(`FAIL ${name}: the highlight is on ${after.cur}, not on ${before.cur}`);
  }
  await ctx.close();
}
await Promise.all([run('e', 40), run('e', 200), run('ArrowLeft', 150)]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
