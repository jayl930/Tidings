// Gmail's < > on a pinned bundle's View all (live 2026-12-21): Older showed
// the bundle's inbox mail for a second (its copy, the only one known), then
// page 2. The page being left stays until the next page comes, as Gmail's own
// inbox keeps it.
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
// Three more Work conversations: 4 in all, 2 a page once paged below.
await page.evaluate(() => { data.push(['Ann', 'Plan', ['Work'], 0], ['Bo', 'Memo', ['Work'], 0], ['Cy', 'Notes', ['Work'], 0]); route(); });
await page.waitForTimeout(2000);
const row = (n) => `[...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('${n}'))`;
await page.evaluate(`${row('Work')}.click()`);
await page.waitForTimeout(3800);
await page.evaluate(`${row('Work')}.querySelector('.pin').click()`);
await page.waitForTimeout(600);
// Paged at 2 from here: the inbox itself stays one page.
await page.evaluate(() => { localStorage.setItem('fake-page-size', '2'); localStorage.setItem('fake-page-search', '1'); document.body.focus(); });
await page.keyboard.press('v');
await page.waitForTimeout(3000);
const ids = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter(r => r.offsetHeight > 0).map(r => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id')), sel);
const p1 = await ids('div[role=main]:not(#gb-snap) tr.zA');
console.log('View all page 1', JSON.stringify(p1), decodeURIComponent(await page.evaluate(() => location.hash)));
if (p1.length !== 2) console.log('FAIL: View all page 1 should show 2 rows');
await page.evaluate(() => localStorage.setItem('fake-route-delay', '800'));
for (const step of ['older', 'newer']) {
  const was = await ids('div[role=main]:not(#gb-snap) tr.zA');
  await page.evaluate((step) => {
    window.__f = [];
    const end = performance.now() + 1500;
    const tick = () => {
      const vis = (s) => [...document.querySelectorAll(s)].filter(r => r.offsetHeight > 0).map(r => r.querySelector('[data-thread-id]')?.getAttribute('data-thread-id'));
      window.__f.push({ real: vis('div[role=main]:not(#gb-snap) tr.zA'), snap: vis('#gb-snap tr.zA') });
      if (performance.now() < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    location.hash = step === 'older' ? location.hash + '/p2' : location.hash.replace(/\/p2$/, '');
  }, step);
  await page.waitForTimeout(1700);
  const f = await page.evaluate(() => window.__f);
  const blank = f.filter(x => !x.real.length && !x.snap.length).length;
  const now = await ids('div[role=main]:not(#gb-snap) tr.zA');
  // The copy is the page being left, or the page coming when it was seen before.
  const other = f.filter(x => !x.real.length && x.snap.length && x.snap.join() !== was.join() && x.snap.join() !== now.join());
  console.log(step, 'frames', f.length, 'blank', blank, 'copy not the page left', other.length, other[0] ? JSON.stringify(other[0].snap) : '', 'now', JSON.stringify(now));
  if (blank > 2) console.log(`FAIL ${step}: blank list while Gmail loads the page`);
  if (other.length) console.log(`FAIL ${step}: the copy showed mail of neither page`);
  if (now.join() === was.join()) console.log(`FAIL ${step}: the page did not change`);
  await page.waitForTimeout(1500);
}
await page.evaluate(() => ['fake-route-delay', 'fake-page-size', 'fake-page-search'].forEach(k => localStorage.removeItem(k)));
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL: page errors');
await ctx.close();
