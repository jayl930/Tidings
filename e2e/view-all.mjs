// View all: a pinned bundle's header has a View all icon after
// Trash all, last, so it stays put when the other two go away in View all
// (it moved under the pointer and a second click landed on Trash all, live
// 2026-12-21, Q106; Jay picked last 12-21). It runs the label search without in:inbox, the header says
// "All mail", hides Archive all / Trash all, and the lit icon (or v) goes back.
// v is ours only with no email open and no row ticked (else Gmail's Move to).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4] || '/tmp';
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// Gmail's toolbar (.G-atb): the header sits above it and shows only when it is there.
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(2000);
const hash = () => page.evaluate(() => decodeURIComponent(location.hash.replace(/\+/g, ' ')));
const header = () => page.evaluate(() => {
  const sr = document.querySelector('gmail-bundles-header')?.shadowRoot;
  const bh = sr?.querySelector('.bh');
  const slot = document.querySelector('.gmail-bundles-header-slot');
  return bh ? { shown: !!slot && slot.style.display !== 'none' && slot.offsetHeight > 0, name: bh.querySelector('h1')?.textContent, sub: bh.querySelector('.bh-new')?.textContent ?? '', btns: [...bh.querySelectorAll('.bh-icon')].map(b => b.getAttribute('aria-label')), tips: [...bh.querySelectorAll('.bh-icon')].map(b => b.dataset.tip), toggleX: (() => { const t = [...bh.querySelectorAll('.bh-icon')].find(b => /^(View all|Inbox only)/.test(b.getAttribute('aria-label'))); return t ? Math.round(t.getBoundingClientRect().left) : null; })() } : null;
});
const clickBtn = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-header').shadowRoot.querySelectorAll('.bh-icon')].find(b => b.getAttribute('aria-label') === t)?.click(), t);
const panelRow = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)), name);

// An unpinned bundle has no View all.
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
const unpinned = await header();
console.log('unpinned', JSON.stringify(unpinned));
if (unpinned?.btns.some(b => b.startsWith('View all'))) console.log('FAIL unpinned bundle shows View all');

// Pin Work: View all comes last.
await page.evaluate(() => { const r = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')); r.querySelector('.pin').click(); });
await page.waitForTimeout(600);
const pinned = await header();
console.log('pinned', JSON.stringify(pinned));
if (!pinned?.shown) console.log('FAIL the header should be on screen in the bundle');
if (!pinned?.btns.at(-1)?.startsWith('View all')) console.log('FAIL View all should be the last button');

await clickBtn('View all');
await page.waitForTimeout(3800);
const h1 = await hash(), all = await header();
console.log('view all', h1, JSON.stringify(all));
if (!/^#search\/label:work$/.test(h1)) console.log('FAIL View all should search label:work without in:inbox');
if (!all?.shown) console.log('FAIL the header should be on screen in View all');
if (!(await page.evaluate(() => document.body.className)).includes('gb-in-bundle')) console.log('FAIL body should keep the bundle class in View all');
if (all?.sub !== 'All mail') console.log('FAIL header should say All mail');
if (all?.btns.join() !== 'Inbox only' || all?.tips.join() !== 'Back to inbox mail (v)') console.log('FAIL only the lit View all icon should show in View all');
if (all?.toggleX !== pinned?.toggleX) console.log('FAIL the View all button moved', pinned?.toggleX, '->', all?.toggleX);
const active = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).className);
console.log('panel row', active);
if (out) await page.screenshot({ path: `${out}/view-all.png` });

// Shift+V is nobody's now: nothing happens.
await page.evaluate(() => document.body.focus());
await page.keyboard.press('Shift+V');
await page.waitForTimeout(600);
if ((await hash()) !== h1) console.log('FAIL Shift+V should do nothing now');
// A ticked row: v is Gmail's (Move to), not ours.
await page.evaluate(() => document.querySelector('div[role=main] tr.zA [role=checkbox]')?.setAttribute('aria-checked', 'true'));
await page.keyboard.press('v');
await page.waitForTimeout(600);
if ((await hash()) !== h1) console.log('FAIL v with a ticked row should be left to Gmail');
await page.evaluate(() => document.querySelector('div[role=main] tr.zA [role=checkbox]')?.setAttribute('aria-checked', 'false'));
// v goes back to the inbox view.
await page.keyboard.press('v');
await page.waitForTimeout(3800);
const h2 = await hash(), back = await header();
console.log('back', h2, JSON.stringify(back));
if (!/^#search\/in:inbox (\(?)label:work\b/.test(h2)) console.log('FAIL v should go back to the inbox search');
if (!back?.btns.at(-1)?.startsWith('View all') || !back.btns.some(b => b.startsWith('Archive all'))) console.log('FAIL inbox view should show View all (last) and Archive all');
if (back?.toggleX !== pinned?.toggleX) console.log('FAIL the View all button moved back', all?.toggleX, '->', back?.toggleX);
console.log('errors', errs);
await ctx.close();
