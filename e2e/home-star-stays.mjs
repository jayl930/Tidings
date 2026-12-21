// Gmail keeps a row on screen after its star is changed, and Home keeps it in
// the card it was in. On Home Gmail then draws the list again in a new tbody,
// which dropped the cards' memory: the row jumped to another card at once
// (live 2026-12-21, Q124: an unstarred row went to Other).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-stars', '1'); localStorage.setItem('fake-star-redraw', '1'); });
const bun = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
// Where the row of a sender shows, by its order on Home, and the card names in order.
const place = (name) => page.evaluate((name) => {
  const rows = [...document.querySelectorAll('#tb tr.zA')];
  const r = rows.find((x) => x.querySelector(`[name="${name}"]`));
  return { order: r ? +r.style.order : null, cards: [...document.querySelectorAll('[data-gbh-name]')].map((e) => e.getAttribute('data-gbh-name')).join('|') };
}, name);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
await bun('Home');
await page.waitForTimeout(2000);
const before = await place('Stripe');
await page.evaluate(() => [...document.querySelectorAll('#tb tr.zA')].find((x) => x.querySelector('[name="Stripe"]')).querySelector('td.apU .T-KT').dispatchEvent(new MouseEvent('click', { bubbles: true })));
await page.waitForTimeout(1200);
const after = await place('Stripe');
const redrawn = await page.evaluate(() => document.querySelectorAll('.T-KT-Jp').length);
console.log('Stripe on Home', JSON.stringify({ before, after, starred: redrawn }));
if (before.order === null || !redrawn) console.log('FAIL test did not reach the case');
if (after.order !== before.order) console.log('FAIL the starred row moved to another card at once');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
