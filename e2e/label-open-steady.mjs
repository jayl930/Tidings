// l on a row: Gmail ticks it and opens its label menu, which blocks the page
// ~0.12s, and the picker showed only after that; then it came up small and
// grew to three times its height once the labels were there (live
// 2026-12-22, Q157). It shows before Gmail is asked, at its full height.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-menu-delay', '150'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
for (const time of ['first', 'second']) {
  await page.evaluate(() => {
    const c = document.querySelector('#tb tr.zA.btb'); c.tabIndex = -1; c.focus();
    const m = (window.__m = { busy: null, shown: null, heights: [] });
    // Gmail's own work as the row is ticked.
    addEventListener('mousedown', (e) => { if (m.busy === null && e.target.closest?.('tr.zA [role=checkbox]')) { m.busy = performance.now(); while (performance.now() - m.busy < 120); } }, { capture: true });
    const t0 = performance.now();
    const f = () => { const w = document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'); if (w) { m.shown ??= performance.now(); m.heights.push(w.offsetHeight); } if (performance.now() - t0 < 1400) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await page.keyboard.press('l');
  await page.waitForTimeout(1500);
  const m = await page.evaluate(() => ({ ...window.__m, items: document.querySelector('gmail-bundles-labels').shadowRoot.querySelectorAll('.lp-i').length }));
  const ahead = m.busy === null || m.shown === null ? null : Math.round(m.busy - m.shown), hs = [...new Set(m.heights)];
  console.log(`${time} l: on screen ${ahead}ms before Gmail's work, heights ${hs.join(' ')}, ${m.items} labels`);
  if (ahead === null || !m.items) console.log('FAIL test set-up: no picker, or the row was never ticked');
  else if (ahead < 0) console.log(`FAIL the picker showed ${-ahead}ms after Gmail's work began`);
  if (time === 'second' && hs.length > 1) console.log(`FAIL the picker changed height as the labels came: ${hs.join(' ')}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
}
// l then Esc at once: nothing left open, no row left ticked.
await page.evaluate(() => { const c = document.querySelector('#tb tr.zA.btb'); c.tabIndex = -1; c.focus(); });
await page.keyboard.press('l'); await page.keyboard.press('Escape');
await page.waitForTimeout(1200);
const left = await page.evaluate(() => ({ picker: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'), menu: !!document.querySelector('body > div.J-M'), ticked: document.querySelectorAll('#tb tr.zA [aria-checked=true]').length, open: [...document.querySelectorAll('h2.hP')].some((h) => h.offsetParent) }));
console.log('l, Esc at once', JSON.stringify(left));
if (left.picker || left.menu || left.ticked || left.open) console.log('FAIL l then Esc at once left something behind');
// Again and again, Esc 20-36ms after l: the last picker's watch for a late menu shut the new one's, and the row stayed ticked 1.5s (Q164).
const stuck = [];
for (const gap of [20, 24, 28, 32, 36, 20, 24, 28, 32, 36, 26, 30]) {
  await page.evaluate(() => { const c = document.querySelector('#tb tr.zA.btb'); c.tabIndex = -1; c.focus(); });
  await page.keyboard.press('l'); await page.waitForTimeout(gap); await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  if (await page.evaluate(() => document.querySelectorAll('#tb tr.zA [aria-checked=true]').length)) { stuck.push(gap); await page.waitForTimeout(1300); }
}
console.log('l, Esc over and over: row left ticked at', JSON.stringify(stuck));
if (stuck.length) console.log(`FAIL the row stayed ticked after l, Esc (${stuck.length} of 12)`);
// Esc while Gmail's menu is still on its way: the row is let go at once, not when the menu comes (live 2026-12-22, Q174).
await page.evaluate(() => { localStorage.setItem('fake-label-menu-delay', '1300'); const c = document.querySelector('#tb tr.zA.btb'); c.tabIndex = -1; c.focus(); });
await page.keyboard.press('l'); await page.waitForTimeout(400);
const wasTicked = await page.evaluate(() => document.querySelectorAll('#tb tr.zA [aria-checked=true]').length);
await page.keyboard.press('Escape'); await page.waitForTimeout(150);
const soon = () => page.evaluate(() => ({ ticked: document.querySelectorAll('#tb tr.zA [aria-checked=true]').length, focus: document.activeElement.tagName, menu: [...document.querySelectorAll('body > div.J-M')].some((m) => getComputedStyle(m).opacity !== '0' && getComputedStyle(m).visibility !== 'hidden') }));
const now = await soon();
await page.waitForTimeout(2500);
const later = await soon();
await page.evaluate(() => localStorage.setItem('fake-label-menu-delay', '150'));
console.log('Esc before the menu came', JSON.stringify({ wasTicked, now, later }));
if (!wasTicked) console.log('FAIL test set-up: the row was not ticked before Esc');
if (now.ticked || now.focus !== 'TR') console.log('FAIL the row stayed ticked, or focus on nothing, until the menu came');
if (later.ticked || later.focus !== 'TR' || later.menu) console.log('FAIL something was left behind once the menu came');
// Gmail draws the row anew while the picker is open: the row it stands for now is unticked, not the old element (live 2026-12-22, Q171).
await page.evaluate(() => { const c = document.querySelector('#tb tr.zA.btb'); c.tabIndex = -1; c.focus(); });
await page.keyboard.press('l');
await page.waitForTimeout(700);
const anew = await page.evaluate(() => { const r = document.querySelector('#tb tr.zA [aria-checked=true]')?.closest('tr'); if (!r) return false; const n = r.cloneNode(true); n.removeAttribute('data-gb-keep'); r.replaceWith(n); return true; });
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
const after = await page.evaluate(() => ({ ticked: document.querySelectorAll('#tb tr.zA [aria-checked=true]').length, focus: document.activeElement.tagName }));
console.log('row drawn anew under the picker', JSON.stringify(after));
if (!anew) console.log('FAIL test set-up: no ticked row under the picker');
if (after.ticked || after.focus !== 'TR') console.log('FAIL the row drawn anew stayed ticked, or focus was lost');
console.log('errors', JSON.stringify(errs));
await ctx.close();
