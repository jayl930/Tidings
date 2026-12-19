// Gmail's go-to shortcuts are g and then a letter (g d Drafts, g l a label,
// g i the inbox). Our keys took the letter (live 2026-12-18, Q55): g d trashed
// the email under the cursor (in the panel, the whole bundle), g l opened our
// label picker over Gmail's "go to label". A letter right after g is Gmail's;
// the same letter on its own is still ours.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-more-news', '4'); });
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && +getComputedStyle(r).opacity > 0.5).map(r => r.querySelector('[name]').getAttribute('name')));
const pickerUp = () => page.evaluate(() => !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'));
const open = async () => {
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); });
};
// In the list: g d, then g l.
await open();
const before = await rows();
await page.keyboard.press('g'); await page.waitForTimeout(150); await page.keyboard.press('d');
await page.waitForTimeout(1500);
const afterGd = await rows();
console.log('list g d:', before.length, '→', afterGd.length);
if (afterGd.length !== before.length) console.log('FAIL g d in the list took a row out:', JSON.stringify(before.filter(x => !afterGd.includes(x))));
await page.keyboard.press('g'); await page.waitForTimeout(150); await page.keyboard.press('l');
await page.waitForTimeout(800);
const up = await pickerUp();
console.log('list g l: picker', up);
if (up) { console.log('FAIL g l opened the label picker'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
// The letter on its own, well after a g, is still ours.
await page.keyboard.press('g'); await page.waitForTimeout(1300); await page.keyboard.press('l');
await page.waitForTimeout(800);
const up2 = await pickerUp();
console.log('list g, 1.3s, l: picker', up2);
if (!up2) console.log('FAIL l on its own did not open the picker');
await page.keyboard.press('Escape'); await page.waitForTimeout(800);
// In the panel: g d must not trash the bundle.
await open();
const before2 = await rows();
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
const focusIn = await page.evaluate(() => document.activeElement?.tagName);
if (focusIn !== 'GMAIL-BUNDLES-PANEL') console.log('FAIL could not move focus to the panel:', focusIn);
await page.keyboard.press('g'); await page.waitForTimeout(150); await page.keyboard.press('d');
await page.waitForTimeout(2500);
const after2 = await rows();
const acts = await page.evaluate(() => window.__menuActs ?? []);
console.log('panel g d (focus', focusIn + '):', before2.length, '→', after2.length, JSON.stringify(acts));
if (after2.length < before2.length) console.log('FAIL g d in the panel trashed rows of the bundle');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
