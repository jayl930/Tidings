// ↓ ↑ with focus left on a button of Gmail's list toolbar (after a click on
// it, or Esc out of its menu): Gmail's menu buttons open their menu on ↓ ↑
// with the first item lit ("Mark all as read" under More), so ↓ then Enter
// marked the whole bundle read (live 2026-12-19). In the list they move the
// cursor, from there too, and no menu opens.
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
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
// Gmail's list toolbar with its More button: ↓ ↑ on it open its menu (Gmail handles them on the button).
await page.evaluate(() => {
  const tm = document.createElement('div');
  tm.setAttribute('gh', 'tm');
  tm.innerHTML = '<div role="button" tabindex="0" aria-haspopup="true" aria-label="More email options" style="display:inline-block;width:20px;height:20px">⋮</div>';
  document.querySelector('div[role=main]').prepend(tm);
  window.__menus = 0;
  tm.firstElementChild.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    window.__menus++;
  });
});
const cursor = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].findIndex((r) => r.classList.contains('btb')));
const focusMore = () => page.evaluate(() => document.querySelector('[gh=tm] [role=button]').focus());
const start = await cursor();
await focusMore();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(400);
const afterDown = await cursor();
await focusMore();
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(400);
const afterUp = await cursor();
const menus = await page.evaluate(() => window.__menus);
console.log('cursor', start, '↓ on More', afterDown, '↑ on More', afterUp, 'menus opened', menus);
if (menus) console.log('FAIL ↓ ↑ on the list toolbar opened its menu');
if (afterDown !== start + 1) console.log('FAIL ↓ on the list toolbar did not move the cursor down');
if (afterUp !== start) console.log('FAIL ↑ on the list toolbar did not move the cursor up');
if (errs.length) console.log('FAIL page errors', errs);
await ctx.close();
