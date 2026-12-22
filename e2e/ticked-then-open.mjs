// x ↓ x, e, and → at once: Gmail keeps the ticked rows ~1s more with its
// cursor on the last of them, and → opened the email just archived; an e found
// no row (2026-12-22, Q248). The cursor moves on as after one row's e.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, { gap, last = false, key = 'ArrowRight' }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 5, 'fake-late-out': 1700 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  const look = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent)?.querySelector('h2.hP')?.dataset.threadPermId?.split(':').pop() ?? null };
  });
  const { ids } = await look(), at = last ? ids.length - 2 : 1;
  for (let i = 0; i < at; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); }
  for (const k of ['x', 'ArrowDown', 'x']) { await page.keyboard.press(k); await page.waitForTimeout(150); }
  await page.keyboard.press('e');
  await page.waitForTimeout(gap);
  await page.keyboard.press(key);
  await page.waitForTimeout(3000);
  const now = await look(), out = ids.slice(at, at + 2), want = last ? ids[at - 1] : ids[at + 2];
  console.log(name, JSON.stringify({ out, want, ...now }));
  if (out.some((x) => now.ids.includes(x))) console.log(`FAIL ${name}: the ticked ones are still there`);
  if (key === 'ArrowRight' && now.pane !== want) console.log(`FAIL ${name}: open is ${now.pane}, not ${want}`);
  if (key === 'e' && (now.ids.includes(want) || now.ids.length !== ids.length - 3)) console.log(`FAIL ${name}: the e after it did not archive ${want}`);
  await ctx.close();
}
await Promise.all([run('two e →', { gap: 50 }), run('two e, → 0.4s later', { gap: 400 }), run('the last two e →', { gap: 300, last: true })]);
await run('two e e', { gap: 300, key: 'e' });
console.log('errors', JSON.stringify(errs));
process.exit(0);
