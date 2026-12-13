// Turning bundles on slides the panel in, which moves Gmail's list right
// while Home's skeleton shows. The skeleton must move with the list, or it
// is left behind under the panel and shows a second "Home" (QA 2026-12-13).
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
await page.waitForTimeout(4000);
await page.click('.gbt-onoff');
await page.waitForTimeout(1500);
// Home's search answers late, so the skeleton stays up for the whole slide.
await page.evaluate(() => {
  localStorage.setItem('fake-route-delay', '1500');
  window.__gap = { max: 0, frames: 0 };
  const tick = () => {
    const sk = document.getElementById('gb-skel');
    const main = [...document.querySelectorAll('div[role="main"]')].find((m) => m.id !== 'gb-snap');
    if (sk && main) {
      window.__gap.frames++;
      window.__gap.max = Math.max(window.__gap.max, Math.abs(sk.getBoundingClientRect().left - main.getBoundingClientRect().left));
    }
    requestAnimationFrame(tick);
  };
  // Start sampling once the skeleton is in, so each frame reads it after it
  // has been placed (rAF callbacks run in the order they were asked for).
  const mo = new MutationObserver(() => {
    if (!document.getElementById('gb-skel')) return;
    mo.disconnect();
    requestAnimationFrame(tick);
  });
  mo.observe(document.body, { childList: true });
});
await page.click('.gbt-onoff');
await page.waitForTimeout(3000);
const gap = await page.evaluate(() => window.__gap);
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('skeleton vs list', JSON.stringify(gap));
if (gap.frames < 5) console.log('FAIL skeleton did not show while turning on');
if (gap.max > 1) console.log(`FAIL skeleton ${gap.max}px away from the list while the panel slid in`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
