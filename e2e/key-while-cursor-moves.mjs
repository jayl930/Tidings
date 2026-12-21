// A key pressed right after e, before Gmail's cursor has moved on from the
// row leaving (~0.17s). We move Gmail's cursor on ourselves once the row has
// faded (rowOut); a key in that gap found no cursor and sent its own j to
// make one, so the cursor went two rows down: l opened no picker (live
// 2026-12-21, QA Q141) and a second e archived the row after the next one.
// The key now waits for the cursor and acts on the row that took its place.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
let failed = false;
const fail = (m) => { failed = true; console.log('FAIL ' + m); };

async function run(second) {
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-archive-delay', '850'); localStorage.setItem('gb-debug', '1'); });
  page.on('console', (m) => { if (process.env.DBG && m.text().includes('dbg')) console.log(m.text().slice(0, 160)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
  await page.keyboard.press('j');
  await page.waitForTimeout(400);
  await page.evaluate(() => { const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); c.tabIndex = -1; c.focus({ preventScroll: true }); });
  const names = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    const name = (r) => r.querySelector('[name]')?.getAttribute('name');
    const i = rows.findIndex((r) => r.classList.contains('btb'));
    const id = (r) => +r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1] - 1000;
    return { first: id(rows[i]), next: id(rows[i + 1]), nextName: name(rows[i + 1]), after: name(rows[i + 2]) };
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(+(process.env.GAP || 60));
  await page.keyboard.press(second);
  await page.waitForTimeout(1500);
  const end = await page.evaluate(() => {
    const name = (r) => r?.querySelector('[name]')?.getAttribute('name');
    const c = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA.btb')].find((r) => r.offsetParent && getComputedStyle(r).display !== 'none');
    const lp = document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp');
    return { rm: window.__rm || [], cursor: name(c), picker: !!lp, ctx: document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp-ctx')?.textContent ?? '' };
  });
  console.log(second, JSON.stringify(names), JSON.stringify(end));
  if (second === 'l') {
    if (!end.picker) fail('l right after e opened no label picker');
    if (end.rm.length !== 1) fail(`l right after e: ${end.rm.length} archived (1 expected)`);
    if (end.picker && !end.ctx.includes(names.nextName)) fail(`l right after e: the picker is on "${end.ctx}", not on the next row ${names.nextName}`);
  } else {
    await page.waitForTimeout(1500);
    const rm = await page.evaluate(() => window.__rm || []);
    if (rm.length !== 2 || !rm.includes(names.first) || !rm.includes(names.next)) fail(`e e: archived ${JSON.stringify(rm)}, expected ${names.first} and ${names.next}`);
  }
  if (errs.length) fail('page errors ' + JSON.stringify(errs));
  await page.close();
}

await run('l');
await run('e');
console.log(failed ? 'FAILED' : 'passed');
await ctx.close();
