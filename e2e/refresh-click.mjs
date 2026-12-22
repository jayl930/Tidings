// A click on a row while Refresh reads the inbox pages: the list on screen is a copy and
// Gmail's rows are hidden under it, so the click did nothing (live 2026-12-19, Q59).
// Now the click is kept and done on the real row once the list is back: open, or tick.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

// Checkboxes with a size, as Gmail's (the fake's are empty divs).
await page.addStyleTag({ content: 'tr.zA [role=checkbox]{display:inline-block;width:18px;height:18px;vertical-align:middle}' });
const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
const shown = () => page.evaluate(() => document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null);
const ticked = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent && r.querySelector('[role=checkbox][aria-checked=true]')).map(r => r.querySelector('[name]')?.getAttribute('name')));

// Refresh, then a click on a row of the copy while the pages are read.
async function duringRefresh(i, where) {
  await page.click('div[act="20"]');
  const up = await page.waitForFunction(() => document.getElementById('gb-snap') && /#inbox\/p\d/.test(location.hash), null, { timeout: 4000, polling: 10 }).then(() => true, () => false);
  if (!up) { console.log('FAIL setup: no copy while the inbox pages were read'); return false; }
  const box = await page.evaluate(({ i, where }) => {
    const r = [...document.querySelectorAll('#gb-snap tr.zA')][i];
    const c = where === 'tick' ? r.querySelector('[role=checkbox]') : r.querySelector('[name]') ?? r;
    const b = c.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, { i, where });
  if (where === 'other') {
    // Nothing of a press on the copy gets to the rows hidden under it, which are the inbox's now (live 2026-12-22, Q176).
    await page.evaluate(() => { window.__under = []; for (const t of ['mousedown', 'mouseup', 'click', 'contextmenu']) document.addEventListener(t, (e) => e.isTrusted && window.__under.push(t + (e.shiftKey ? '+shift' : '')), true); });
    await page.mouse.click(box.x, box.y, { button: 'right' });
    await page.keyboard.down('Shift'); await page.mouse.click(box.x, box.y); await page.keyboard.up('Shift');
    const under = await page.evaluate(() => ({ under: window.__under, up: !!document.getElementById('gb-snap') }));
    console.log('right click, Shift+click', JSON.stringify(under));
    if (under.under.length) console.log('FAIL presses on the copy reached the page under it:', under.under.join(' '));
  } else await page.mouse.click(box.x, box.y);
  await page.waitForFunction(() => !document.getElementById('gb-snap') && !/#inbox/.test(location.hash), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(900);
  return true;
}

if (await duringRefresh(2, 'open')) {
  const s = await shown();
  console.log('open', JSON.stringify({ shown: s, want: names[2] }));
  if (s !== names[2]) console.log('FAIL a click on a row while Refresh ran did not open it', JSON.stringify({ shown: s, want: names[2] }));
}
await page.keyboard.press('Escape');
await page.locator('div[role=main] .Nu.S3 h2.hP').click().catch(() => {});
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(600);

if (await duringRefresh(3, 'tick')) {
  const t = await ticked();
  console.log('tick', JSON.stringify({ ticked: t, want: names[3], shown: await shown() }));
  if (t.length !== 1 || t[0] !== names[3]) console.log('FAIL a click on a row\'s checkbox while Refresh ran did not tick it', JSON.stringify(t));
}

await duringRefresh(1, 'other');
console.log('errors', JSON.stringify(errs));
await ctx.close();
