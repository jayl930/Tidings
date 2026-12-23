// A key held on the copy during a label fill, and one more just as the copy goes: they reach Gmail in the order
// pressed. The later one went first: e, e, and it archived the email the first was for, which then found it gone,
// so one e was lost (QA 2026-12-23, Q308). The page is busy as the copy goes, as live.
// node e2e/keys-in-order.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(first, then, want) {
  const name = `${first}, ${then}`;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  let sent = null;
  await page.exposeFunction('__copyGone', () => { sent ??= page.keyboard.press(then); });
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 20, 'fake-label-menu': 1, 'fake-label-menu-delay': 60, 'fake-label-work-ms': 300, 'fake-label-toast-ms': 250 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.locator('gmail-bundles-panel .bun[data-key*="Work"]').click();
  await page.waitForFunction(() => document.body.classList.contains('gb-relabel') && document.querySelector('#gb-snap'), null, { timeout: 15000, polling: 'raf' });
  await page.evaluate(() => {
    const mo = new MutationObserver(() => {
      if (document.querySelector('#gb-snap')) return;
      mo.disconnect();
      window.__copyGone();
      for (const end = performance.now() + 200; performance.now() < end;);
    });
    mo.observe(document.body, { childList: true });
  });
  await page.keyboard.press(first);
  await page.waitForTimeout(4500);
  const end = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getClientRects().length).map((r) => (r.classList.contains('btb') ? '>' : '') + r.innerText.replace(/\s+/g, ' ').slice(0, 6)),
    gone: data.filter((d) => d[5]).map((d) => d[1]),
  }));
  console.log(name, JSON.stringify(end));
  if (!sent) fails.push(`${name}: the copy never went`);
  if (JSON.stringify(end.gone) !== JSON.stringify(want)) fails.push(`${name}: archived ${JSON.stringify(end.gone)}, not ${JSON.stringify(want)}`);
  await ctx.close();
}
await Promise.all([run('e', 'e', ['3 issues', 'Roadmap']), run('ArrowDown', 'e', ['Roadmap'])]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
