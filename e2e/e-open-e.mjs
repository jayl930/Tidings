// e, → and e again in the right split: with an email open Gmail can keep the
// first one, ticked, till the list is loaded again (live 2026-12-22), and its e is
// for ticked rows first. The second email left our list and stayed in the inbox
// (Q255). Same for # and for s (the star went to the archived one).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(key) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(key + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 5, 'fake-late-out': 600000, 'fake-async-keys': 1 })) localStorage.setItem(k, String(v)); });
  // The rows Gmail has ticked as the key reaches it.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.addEventListener('keydown', (e) => {
    if ([69, 51, 83].includes(e.keyCode) && !e.defaultPrevented) (window.__at ??= []).push([...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.querySelector('[role=checkbox][aria-checked=true]')).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()).join('+'));
  })));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => (b.title || b.getAttribute('aria-label') || b.textContent).includes(t)).click(), t);
  const ids = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset)).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()));
  await bundle('Newsletters');
  await page.waitForTimeout(2500);
  const was = await ids();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('e');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  await page.evaluate(() => (window.__at = []));
  await page.keyboard.press(key);
  await page.waitForTimeout(1500);
  const at = await page.evaluate(() => window.__at);
  await bundle('Work');
  await page.waitForTimeout(2500);
  await bundle('Newsletters');
  await page.waitForTimeout(3000);
  const now = await ids(), left = was.filter((x) => !now.includes(x)).join(), want = was.slice(1, key === 'e' ? 3 : 2).join(); // (the fake has no # on an open email)
  console.log(key, JSON.stringify({ was, now, ticked: at }));
  if (left !== want) console.log(`FAIL ${key}: ${left} left the bundle, not ${want}`);
  if (at.length !== 1 || at[0]) console.log(`FAIL ${key}: ${at.length} keys to Gmail, with "${at}" still ticked`);
  await ctx.close();
}
await Promise.all(['e', '#', 's'].map(run));
console.log('errors', JSON.stringify(errs));
process.exit(0);
