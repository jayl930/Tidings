// Right split, reading with ↓: an unread email that stays a moment is marked
// read (Gmail's Shift+I), and Gmail shows "Conversation marked as read ·
// Undo". That toast was taken for an archive of the email on screen, so ↓
// to the next email within 2.5s dropped it from the inbox we keep: the
// panel's inbox total went down by one per email read, and the bundle's copy
// (the list shown while Gmail searches, after z) left it out; it faded back
// in when Gmail's list came (live 2026-12-21, Q143). Reading drops nothing.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); });
await page.reload();
await page.waitForTimeout(4500);
const foot = () => page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.sum')?.textContent ?? '');
const total = (s) => +(s.match(/in (\d+)/)?.[1] ?? NaN);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
const before = await foot();
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[0].classList.add('btb'); rows[0].focus(); });
const unread = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).slice(0, 4).map(r => r.classList.contains('zE')));
console.log('unread rows before', JSON.stringify(await unread()));
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
for (let i = 0; i < 2; i++) {
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(1200);
}
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(3000);
const after = await foot();
const marks = await page.evaluate(() => window.__marks || 0);
console.log('footer before', before, '| after', after, '| marks', marks, '| toasts', JSON.stringify(await page.evaluate(() => window.__toasts || [])));
if (marks < 2) console.log('FAIL the test read too few unread emails to mark', marks);
if (total(before) !== total(after)) console.log(`FAIL reading dropped emails from the inbox: total ${total(before)} -> ${total(after)}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
