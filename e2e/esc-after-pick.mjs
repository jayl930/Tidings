// A label picked with l, then Esc at once, while Gmail's labels are still on
// their way (just after an e, or on the copy after z): the picker stayed on
// screen up to ~3s and took the next keys, so a d was lost (2026-12-22, Q204),
// or the label never went on (Q203). The picker closes at once, the label goes
// on, and the next key does what it does, after it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
// Gmail's j moves the focus along with its cursor.
const ext = process.argv[2], move = "rows[i+1].classList.add('btb');", fixture = fs.readFileSync(process.argv[3], 'utf8').replace(move, move + 'rows[i+1].tabIndex=-1;rows[i+1].focus();');
if (!fixture.includes('rows[i+1].focus()')) console.log('FAIL the fake changed: its j does not move the focus');
const errs = [];
async function run(name, keys, wantGone, wantLabel) {
  const shown = () => page.evaluate(() => !!document.querySelector('[data-gb-labels]')?.shadowRoot?.querySelector('.lp'));
  let shownAfter = false, everShown = false;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-more-news': 16, 'fake-label-menu': 1, 'fake-route-delay': 1500, 'fake-route-hold': 500, 'fake-undo-offer-ms': 1000, 'fake-archive-delay': 600 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(5500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); }
  const gone = () => page.evaluate(() => data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean));
  const labelled = () => page.evaluate(() => data.map((d, i) => (d[2].includes('Receipts') ? 1000 + i : 0)).filter(Boolean));
  const ids = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].map((r) => [+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop(), r.classList.contains('btb')]); return rows.slice(rows.findIndex((r) => r[1])).map((r) => r[0]); });
  const before = { gone: await gone(), labelled: await labelled() };
  for (const [k, wait] of keys) {
    if (k.length > 1 && k !== 'Enter' && k !== 'Escape') await page.keyboard.type(k, { delay: 20 }); else await page.keyboard.press(k);
    if (k === 'Enter') everShown = await shown();
    await page.waitForTimeout(wait);
    if (k === 'Escape') shownAfter = await shown();
  }
  await page.waitForTimeout(6500);
  const now = { gone: (await gone()).filter((x) => !before.gone.includes(x)), labelled: (await labelled()).filter((x) => !before.labelled.includes(x)) };
  const want = { gone: wantGone.map((i) => ids[i]), labelled: (wantLabel ?? []).map((i) => ids[i]) };
  console.log(name, 'want', JSON.stringify(want), 'got', JSON.stringify(now));
  if (JSON.stringify(now) !== JSON.stringify(want)) console.log(`FAIL ${name}: another email was changed, or none`);
  if (!everShown) console.log(`FAIL ${name}: the picker never showed`);
  if (shownAfter) console.log(`FAIL ${name}: the picker is still on screen after Esc`);
  await ctx.close();
}
const pick = (wait, then) => [['l', wait], ['Rec', 60], ['Enter', 100], ['Escape', then]];
await Promise.all([run('e z l Esc d', [['e', 90], ['z', 160], ...pick(60, 120), ['d', 100]], [0], [0]), run('e z l Esc z', [['e', 90], ['z', 160], ...pick(60, 500), ['z', 100]], [], [])]);
await Promise.all([run('e l Esc', [['e', 90], ...pick(200, 100)], [0], [1]), run('l Esc d', [...pick(20, 60), ['d', 100]], [0], [0])]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
