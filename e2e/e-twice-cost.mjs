// e, then e again ~0.2s later in a long bundle. Every row below was put back
// and sent on with a page layout of its own: 57 rows froze real Gmail ~0.23s
// at the second e, and again as the first glide ended (QA Q149, live
// 2026-12-22). The rows go together now, on one layout: the number of style
// passes must not grow with the list. The same for one e on two ticked rows
// (0.2s before anything moved, QA Q156, live 2026-12-22).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];

/** Style passes from the second e (or the one e on two ticked rows) until both rows are out, with `more` extra rows. */
async function passes(more, ticked = false) {
  // A browser of its own: the runs go side by side, and the fake's settings are per browser.
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript((n) => { localStorage.setItem('fake-more-news', String(n)); localStorage.setItem('fake-archive-delay', '850'); }, more);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA'); document.querySelectorAll('tr.btb').forEach((r) => r.classList.remove('btb')); c.classList.add('btb'); c.tabIndex = -1; c.focus({ preventScroll: true }); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const count = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'RecalcStyleCount').value;
  const rows = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent).length);
  if (ticked) {
    await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].slice(0, 2).forEach((r) => r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true')));
    await page.waitForTimeout(300);
  } else {
    await page.keyboard.press('e');
    await page.waitForTimeout(200);
  }
  const a = await count();
  await page.keyboard.press('e');
  await page.waitForTimeout(500);
  const n = (await count()) - a;
  const out = await page.evaluate(() => document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA[data-gb-out]').length);
  await ctx.close();
  return { rows, n, out };
}
for (const ticked of [false, true]) {
  const how = ticked ? 'two ticked rows, e' : 'e, e';
  const [few, many] = await Promise.all([passes(4, ticked), passes(50, ticked)]);
  console.log(`${how}: style passes`, JSON.stringify({ few, many }));
  if (many.out < 2) console.log(`FAIL ${how}: both rows should be on their way out, saw`, many.out);
  if (many.rows < few.rows + 40) console.log('FAIL the long list is not long', many.rows);
  const extra = many.n - few.n;
  if (extra > (many.rows - few.rows) * 0.5) console.log(`FAIL ${how}: ${extra} more style passes for ${many.rows - few.rows} more rows: one per row`);
}
console.log('errors', JSON.stringify(errs));
