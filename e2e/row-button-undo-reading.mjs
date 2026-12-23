// Reading in the right split, another row archived with its own button, z: the row comes back and the
// email being read stays open. It was replaced by the one back, which got marked read (QA 2026-12-23, Q304).
// node e2e/row-button-undo-reading.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
// Read `reads`, archive row `out` by its button, read `then` (if any), z `wait` ms after.
async function run(name, reads, out, then, wait) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-route-delay': 300, 'fake-row-buttons': 1, 'fake-click-empty': 1, 'fake-undo-offer-ms': 500, 'fake-row-button-ms': 400 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.locator('gmail-bundles-panel .bun[data-key*="Newsletters"]').click();
  await page.waitForTimeout(2500);
  const click = async (id, button) => {
    const at = await page.evaluate(([id, button]) => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + id));
      const b = (button ? row.querySelector('li.bqX.brq') : row).getBoundingClientRect();
      return [b.left + Math.min(b.width / 2, 60), b.top + b.height / 2];
    }, [id, button]);
    await page.mouse.move(...at);
    await page.waitForTimeout(100);
    await page.mouse.click(...at);
  };
  // (The test page's first click opens the cursor's row, the next ones the row clicked.)
  await click(1000, false);
  await page.waitForTimeout(600);
  await click(reads, false);
  await page.waitForTimeout(1200);
  await click(out, true);
  if (then) {
    await page.waitForTimeout(900);
    await click(then, false);
  }
  await page.waitForTimeout(wait);
  await page.evaluate(() => {
    window.__open = [];
    const f = () => {
      const t = document.querySelector('h2.hP')?.getAttribute('data-thread-perm-id')?.split(':').pop();
      if (t && window.__open.at(-1) !== t) window.__open.push(t);
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.press('z');
  await page.waitForTimeout(3500);
  const end = await page.evaluate((id) => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')];
    const of = (r) => r?.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop() ?? null;
    const back = rows.find((r) => of(r) === String(id));
    return { opened: window.__open, open: document.querySelector('h2.hP')?.getAttribute('data-thread-perm-id')?.split(':').pop() ?? null, cursor: of(rows.find((r) => r.classList.contains('btb'))), back: !!back, unread: !!back?.classList.contains('zE') };
  }, out);
  console.log(name, JSON.stringify(end));
  const reading = String(then ?? reads);
  if (!end.back) fails.push(`${name}: the row did not come back`);
  else if (!end.unread) fails.push(`${name}: the row back was marked read`);
  if (end.open !== reading || end.opened.some((o) => o !== reading)) fails.push(`${name}: reading ${reading}, but the pane had ${end.opened.join(', ')} and ends on ${end.open}`);
  if (end.cursor !== reading) fails.push(`${name}: the cursor is on ${end.cursor}`);
  await ctx.close();
}
await Promise.all([run('z soon', 1006, 1009, null, 250), run('z later', 1006, 1009, null, 1500), run('another read since', 1006, 1008, 1010, 900)]);
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS');
if (errs.length) console.log('errors', errs);
process.exit(fails.length || errs.length ? 1 : 0);
