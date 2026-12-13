// The bundle header is parked (held where it was) while Gmail swaps the list's
// container during a switch. When Gmail's toolbar comes back, the header must
// go back onto it at once: left parked, the toolbar drew at the top of the
// list under the parked header (QA 2026-12-13, Home showed them overlapping).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(2000);
const open = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
await open('Newsletters');
await page.waitForTimeout(3800);
await open('Work');
await page.waitForTimeout(3800);
// Gmail's next list now takes a while: the snapshot stands in meanwhile.
await page.evaluate(() => localStorage.setItem('fake-route-delay', '2500'));
await open('Newsletters');
await page.waitForTimeout(150);
const res = await page.evaluate(async () => {
  const slot = document.querySelector('.gmail-bundles-header-slot');
  const main = document.querySelector('[role=main]:not(#gb-snap):not(#gb-snap-tb)');
  const snap = !!document.getElementById('gb-snap');
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  // Gmail hides the old container...
  main.style.display = 'none';
  await frame(); await frame();
  const parked = slot.parentElement?.className === 'gmail-bundles-header-parking';
  // ...and shows the new one with its toolbar.
  main.style.display = '';
  await frame();
  const bar = [...main.querySelectorAll('.G-atb')].find((b) => b.offsetParent);
  return { snap, parked, afterParent: slot.parentElement?.className || slot.parentElement?.tagName, onBar: slot.nextElementSibling === bar };
});
console.log('result', JSON.stringify(res));
if (!res.snap) console.log('FAIL no snapshot during the switch (test setup)');
if (!res.parked) console.log('FAIL header was not parked when the container hid (test setup)');
if (!res.onBar) console.log('FAIL header stayed parked after the toolbar came back');
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
