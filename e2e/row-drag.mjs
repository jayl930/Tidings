// A row dragged in a bundle: Gmail draws its "Label 1 conversation" ghost
// under the pointer, for a drop on a label in its left list, which our panel
// stands in place of and takes no drops: the drag led nowhere (live 2026-12-21).
// Jay's pick C: no drag at all. While a row is pressed and moved, the ghost
// must not show and the page must not take Gmail's "grabbing" cursor; a plain
// click still reaches the row.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-row-drag', '1'); localStorage.setItem('fake-more-news', '3'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const box = await page.evaluate(() => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(x => x.offsetParent)[1]; const b = r.querySelector('.bog').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
const look = () => page.evaluate(() => {
  const g = document.querySelector('body > .lE');
  const shown = !!g && getComputedStyle(g).display !== 'none' && g.getBoundingClientRect().height > 0;
  return { ghost: shown, cursor: getComputedStyle(document.body).cursor };
});
// The fake draws Gmail's ghost: check that it is there at all (a drag in plain Gmail shows it).
const fakeDraws = await page.evaluate(() => !!localStorage.getItem('fake-row-drag'));
await page.mouse.move(box.x, box.y);
await page.mouse.down();
const during = [];
for (let i = 1; i <= 8; i++) { await page.mouse.move(box.x + i * 20, box.y + i * 25); during.push(await look()); }
const ghostMade = await page.evaluate(() => !!document.querySelector('body > .lE'));
await page.mouse.up();
// Gmail keeps its ghost ~0.3s after the mouse is let go (live): it must not show then either.
const released = [];
for (let i = 0; i < 8; i++) { released.push(await look()); await page.waitForTimeout(50); }
await page.waitForTimeout(300);
const after = await look();
const pressLeft = await page.evaluate(() => [...document.body.classList].filter((c) => c.includes('press')));
console.log('fake', fakeDraws, '| ghost made by the fake', ghostMade, '| during', JSON.stringify([...new Set(during.map((d) => `${d.ghost ? 'ghost' : 'none'}/${d.cursor}`))]), '| after', JSON.stringify(after), '| classes left', JSON.stringify(pressLeft));
if (!ghostMade) console.log('FAIL the fake did not start its drag (the test checks nothing)');
if (during.some((d) => d.ghost)) console.log('FAIL Gmail\'s drag ghost showed while a row was dragged');
if (during.some((d) => d.cursor === 'grabbing')) console.log('FAIL the page took Gmail\'s grabbing cursor while a row was dragged');
if (released.some((d) => d.ghost)) console.log('FAIL Gmail\'s drag ghost showed after the mouse was let go');
if (after.ghost || after.cursor === 'grabbing' || pressLeft.length) console.log('FAIL something of the drag stayed after the mouse was let go');
// A plain click still reaches the row (Gmail moves its cursor there).
await page.mouse.click(box.x, box.y);
await page.waitForTimeout(300);
const clicked = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(x => x.offsetParent); return { hash: location.hash, rows: rows.length }; });
console.log('after a click', JSON.stringify(clicked));
console.log('errors', JSON.stringify(errs));
await ctx.close();
