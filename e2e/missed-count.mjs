// A bundle whose search leaves out one of its emails: its number in the panel stays while the bundle is
// searched again with it (it fell by one, the unread dot went, and both came back; QA 2026-12-23, Q303).
// node e2e/missed-count.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const log = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => /bundle search missed/.test(m.text()) && log.push(m.text()));
await page.addInitScript(() => {
  localStorage.setItem('gb-debug', '1');
  localStorage.setItem('fake-route-delay', '300');
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => {
  window.__seen = [];
  const f = () => {
    const t = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun[data-key*="Work"]')?.textContent.replace(/\s+/g, ' ').trim();
    if (window.__seen.at(-1) !== t) window.__seen.push(t);
    requestAnimationFrame(f);
  };
  f();
});
await page.locator('gmail-bundles-panel .bun[data-key*="Work"]').click();
await page.waitForTimeout(1800);
const seen = await page.evaluate(() => window.__seen);
console.log(JSON.stringify(seen), log.length);
if (!log.length) fails.push('nothing was left out: the test shows nothing');
if (seen.length !== 1) fails.push('the bundle’s number changed: ' + seen.join(' → '));
await ctx.close();
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS');
if (errs.length) console.log('errors', errs);
process.exit(fails.length || errs.length ? 1 : 0);
