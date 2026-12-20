// Gmail's Horizontal split: the list stands above the pane. While no email is open the empty pane is
// hidden and the list has the whole height; an email opening shows the pane and the list gets short.
// The row opened low in the list (→ on it) stood behind the pane, out of sight (live 2026-12-20, Q103):
// Gmail's own list is always short there and keeps its cursor row in sight. Now it stays in sight.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-h', '1'); localStorage.setItem('fake-more-news', '30'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === 'Newsletters').click());
await page.waitForTimeout(3000);

const state = () => page.evaluate(() => {
  const r = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA.btb')].find((x) => x.offsetParent);
  const sc = document.querySelector('div[role=main]:not([id]) .Nu.tf');
  const pane = document.querySelector('div[role=main]:not([id]) .Nu.S3');
  if (!r || !sc) return null;
  const b = r.getBoundingClientRect(), s = sc.getBoundingClientRect();
  return { row: r.textContent.slice(0, 30), top: Math.round(b.top), bottom: Math.round(b.bottom), listTop: Math.round(s.top), listBottom: Math.round(s.bottom), open: !!pane?.querySelector('h2.hP'), paneTop: pane ? Math.round(pane.getBoundingClientRect().top) : null };
});
// A row low in the full-height list: well below where the list ends once the pane shows.
await page.locator('div[role=main]:not([id]) .Nu.tf').click({ position: { x: 600, y: 5 } }).catch(() => {});
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter(r => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[11].classList.add('btb'); });
const before = await state();
console.log('before open', JSON.stringify(before));
if (!before || before.open) console.log('FAIL setup', JSON.stringify(before));
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const after = await state();
console.log('after open', JSON.stringify(after));
if (!after?.open) console.log('FAIL setup: no email opened');
else if (after.bottom > after.listBottom + 1 || after.top < after.listTop - 1) console.log('FAIL the row opened is out of sight behind the pane', JSON.stringify(after));
if (errs.length) console.log('FAIL page errors', errs);
console.log('split-h-open passed (unless FAIL above)');
await ctx.close();
