// Filling a label in (a conversation the label search misses) happens out of
// sight (QA 2026-12-14). It ran the moment the bundle opened, while the user
// was going down the bundles: the list went blank, Gmail's label menu opened
// and closed four times, its toasts showed, and keys did nothing. Now it
// waits until the user has been still a moment, works on the list on screen
// (Gmail goes nowhere), the bundle stays on screen with its header, and
// Gmail's menu and toasts never show. The label is filled in (off and on in
// one opening of the menu).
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
await page.evaluate(() => localStorage.setItem('fake-label-menu', '1'));
await page.waitForTimeout(2000);
await page.evaluate(() => { location.hash = '#inbox'; }); // the inbox shows "3 issues" with its Work label
await page.waitForTimeout(3600);

// Every frame, just before paint: header, whose rows, Gmail's menu and toast on screen.
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  const seen = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  let flip = 0;
  new ResizeObserver(() => {
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')];
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && +getComputedStyle(r).opacity > 0.5);
    const rows = (snap.length ? snap : real).map((r) => r.querySelector('.bog')?.textContent).sort().join('+') || '-';
    const header = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '';
    window.__frames.push({ t: Math.round(performance.now()), header, rows, menu: seen(document.getElementById('fake-menu')), toast: seen(document.getElementById('fake-toast')), hash: decodeURIComponent(location.hash) });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});

// Open Work, then keep moving in its list for a while (j/k-like arrows).
// A real click, as the user's: the fill waits for them to be still.
const at = await page.evaluate(() => { const r = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await page.mouse.click(at[0], at[1]);
const tOpen = await page.evaluate(() => performance.now());
for (let i = 0; i < 6; i++) { await page.waitForTimeout(400); await page.keyboard.press(i % 2 ? 'ArrowUp' : 'ArrowDown'); }
const tLastKey = await page.evaluate(() => performance.now());
await page.waitForTimeout(9000);

const r = await page.evaluate(() => ({ frames: window.__frames, clicks: window.__labelClicks ?? [], clickAt: window.__labelClickAt ?? [], toasts: window.__toasts ?? [], d: data[2], hash: decodeURIComponent(location.hash) }));
const after = r.frames.filter((f) => f.t > tOpen + 600);
const fillAt = r.clickAt[0];
const during = fillAt === undefined ? [] : r.frames.filter((f) => f.t > fillAt - 1000 && f.t < r.clickAt[r.clickAt.length - 1] + 1000);
console.log('label clicks', JSON.stringify(r.clicks), '| toasts', r.toasts.length, '| "3 issues" labels', JSON.stringify(r.d[2]), 'missed', r.d[4]);
console.log('filled in', fillAt ? Math.round(fillAt - tLastKey) + 'ms after the last key' : 'never', '| now at', r.hash, '| addresses around it', JSON.stringify([...new Set(during.map((f) => f.hash))]));
console.log('on screen after opening Work:', [...new Set(after.map((f) => `${f.header}|${f.rows}${f.menu ? '|MENU' : ''}${f.toast ? '|TOAST' : ''}`))].join(' > '));
if (!r.d[2].includes('Work') || r.d[4]) console.log('FAIL the Work label was not filled in');
if (r.clicks.join(' ') !== '-Work +Work') console.log('FAIL expected the label off then on once', JSON.stringify(r.clicks));
if (fillAt === undefined) console.log('FAIL the fill never ran');
else if (fillAt < tLastKey + 1500) console.log('FAIL the fill started while the user was still pressing keys');
if (new Set(during.map((f) => f.hash)).size > 1) console.log('FAIL Gmail went elsewhere for the fill');
if (after.some((f) => f.menu)) console.log('FAIL Gmail\'s label menu showed', after.filter((f) => f.menu).length, 'frames');
if (after.some((f) => f.toast)) console.log('FAIL Gmail\'s toast showed', after.filter((f) => f.toast).length, 'frames');
if (after.some((f) => f.header !== 'Work')) console.log('FAIL the header left Work', JSON.stringify(after.find((f) => f.header !== 'Work')));
if (after.some((f) => f.rows === '-')) console.log('FAIL the list went blank', after.filter((f) => f.rows === '-').length, 'frames');
if (!/label:work/i.test(r.hash)) console.log('FAIL not back on Work', r.hash);
await page.evaluate(() => localStorage.removeItem('fake-label-menu'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
