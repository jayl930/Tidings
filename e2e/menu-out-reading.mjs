// Reading in the right split, another row archived or deleted from Gmail's right-click menu: it leaves at once, with
// the usual motion, and the email being read stays. It stood there ~2s, then it was gone (live 2026-12-23, Q314).
// node e2e/menu-out-reading.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(name, item, reads, out) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-route-delay': 300, 'fake-row-menu': 1, 'fake-archive-delay': 2000, 'fake-click-empty': 1, 'fake-undo-offer-ms': 500 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.locator('gmail-bundles-panel .bun[data-key*="Newsletters"]').click();
  await page.waitForTimeout(2500);
  const click = async (id, button = 'left') => {
    const at = await page.evaluate((id) => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + id));
      const b = row.getBoundingClientRect();
      return [b.left + Math.min(b.width / 2, 60), b.top + b.height / 2];
    }, id);
    await page.mouse.move(...at);
    await page.waitForTimeout(100);
    await page.mouse.click(...at, { button });
  };
  await click(1000);
  await page.waitForTimeout(600);
  await click(reads);
  await page.waitForTimeout(1200);
  await click(out, 'right');
  await page.waitForTimeout(200);
  await page.evaluate((id) => {
    const t0 = performance.now();
    window.__out = null;
    const f = () => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + id));
      if (!row || row.dataset.gbOut !== undefined) return (window.__out = { ms: Math.round(performance.now() - t0), motion: !!row });
      requestAnimationFrame(f);
    };
    f();
  }, out);
  await page.locator('#fake-row-menu [role=menuitem]', { hasText: item }).click();
  await page.waitForTimeout(3500);
  const end = await page.evaluate(() => ({ out: window.__out, open: document.querySelector('h2.hP')?.getAttribute('data-thread-perm-id')?.split(':').pop() ?? null, gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean) }));
  console.log(name, JSON.stringify(end));
  if (!end.out?.motion || end.out.ms > 600) fails.push(`${name}: the row left after ${end.out?.ms} ms${end.out?.motion ? '' : ', with no motion'}`);
  if (end.open !== String(reads)) fails.push(`${name}: reading ${reads}, but ${end.open} is open`);
  await ctx.close();
}
await Promise.all([run('Archive', 'Archive', 1006, 1009), run('Delete', 'Delete', 1006, 1008)]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
