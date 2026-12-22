// After z a bundle is searched again and a copy of its list stands in (~3s
// live). d pressed then deleted the email Gmail's cursor was on in the list
// hidden under the copy, not the one the user saw it on, and e did nothing
// (2026-12-22, Q184). Now the row under the copy's cursor leaves at once and
// Gmail takes out that same email once its list is in.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, keys, check) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  // Gmail keeps the old rows 0.6s, then its list is blank until the search is done.
  await page.addInitScript(() => { localStorage.setItem('fake-more-news', '16'); localStorage.setItem('fake-route-delay', '2200'); localStorage.setItem('fake-route-hold', '600'); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(6000);
  const click = async (n) => page.mouse.click(...(await page.evaluate((n) => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === n).getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; }, n)));
  const state = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    return { on: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on .name')?.textContent, copy: id(document.querySelector('#gb-snap tr.btb')), snap: !!document.getElementById('gb-snap'), cursor: id(real.find((r) => r.classList.contains('btb'))), rows: real.map(id), kept: data.filter((d) => !d[5]).length };
  });
  await click('Newsletters');
  await page.waitForTimeout(4000);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(60);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100); }
  const s0 = await state();
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  await page.keyboard.press('z');
  await page.waitForTimeout(300);
  const at = await state();
  // What is on screen of the row, frame by frame.
  await page.evaluate((id) => {
    const t0 = performance.now();
    window.__shown = [];
    const f = () => {
      const el = [...document.querySelectorAll('tr.zA')].filter((r) => r.querySelector(`[data-thread-id$=":${id}"]`) && r.offsetParent && getComputedStyle(r).visibility !== 'hidden' && +getComputedStyle(r).opacity > 0.5);
      window.__shown.push([Math.round(performance.now() - t0), el.length > 0]);
      requestAnimationFrame(f);
    };
    f();
  }, at.copy);
  for (const k of keys) {
    if (k.startsWith('click ')) await click(k.slice(6));
    else await page.keyboard.press(k);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(7000);
  const end = await state();
  const shown = await page.evaluate(() => window.__shown);
  const r = { target: at.copy, next: s0.rows[s0.rows.indexOf(at.copy) + 1], next2: s0.rows[s0.rows.indexOf(at.copy) + 2], gone: s0.rows.filter((x) => !end.rows.includes(x)), end, lastShown: Math.max(0, ...shown.filter((s) => s[1]).map((s) => s[0])), hidden: Math.min(...shown.filter((s) => !s[1]).map((s) => s[0]), 99999) };
  console.log(name, JSON.stringify({ ...r, end: { ...end, rows: end.rows.length } }));
  if (!at.snap || !at.copy || at.copy === at.cursor) console.log(`FAIL ${name}: the test did not reach the case`);
  for (const f of check(r, s0)) console.log(`FAIL ${name}: ${f}`);
  await ctx.close();
}
const only = (r, ids) => (r.gone.join() === ids.join() ? [] : [`${ids.join() || 'nothing'} should have gone, ${r.gone.join() || 'nothing'} did`]);
const oneMotion = (r) => (r.hidden > 400 || r.lastShown > r.hidden ? [`the row should leave at once and stay away: gone at ${r.hidden}ms, last seen at ${r.lastShown}ms`] : []);
const cursorOn = (r, id) => (r.end.cursor === id ? [] : [`the cursor should be on ${id}, it is on ${r.end.cursor}`]);
await Promise.all([
  run('d', ['d'], (r) => [...only(r, [r.target]), ...oneMotion(r), ...cursorOn(r, r.next)]),
  run('e e', ['e', 'e'], (r) => [...only(r, [r.target, r.next]), ...oneMotion(r), ...cursorOn(r, r.next2)]),
]);
await Promise.all([
  run('down e', ['ArrowDown', 'e'], (r) => [...only(r, [r.next]), ...cursorOn(r, r.next2)]),
  run('e z', ['e', 'z'], (r, s0) => [...only(r, []), ...cursorOn(r, r.target), ...(r.end.kept === s0.kept ? [] : ['an email left the inbox'])]),
]);
await run('e, another bundle', ['e', 'click Work'], (r, s0) => [
  ...(r.end.on === 'Work' ? [] : [`Work was clicked, ${r.end.on} is on`]),
  ...(r.end.kept === s0.kept - 1 ? [] : [`one email should have been archived, ${s0.kept - r.end.kept} were`]),
]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
