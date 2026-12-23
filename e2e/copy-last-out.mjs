// e on the only email of a bundle just picked, while our copy of it stands in for Gmail's list. It leaves at once,
// as with more emails there. It waited for Gmail's list, 1-3s with nothing to see; a bundle picked meanwhile and the
// e was lost, and z undid the e before it, another email (QA 2026-12-23, Q307).
// The same with d, and the row's own Archive button (it did nothing at all).
// node e2e/copy-last-out.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(tag, before, after, want, how = 'e') {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${tag}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-route-delay': 1500, 'fake-undo-offer-ms': 300, 'fake-row-buttons': 1, 'fake-row-hover': 1 })) localStorage.setItem(k, String(v));
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const pick = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), name);
  const look = () => page.evaluate(() => {
    const copy = document.getElementById('gb-snap');
    const rows = [...(copy ?? document.querySelector('div[role=main]')).querySelectorAll('tr.zA')].filter((r) => r.getClientRects().length && +getComputedStyle(r).opacity > 0.1);
    return {
      copy: !!copy,
      rows: rows.map((r) => r.querySelector('.bog, .y6')?.textContent ?? r.innerText),
      lit: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on')?.textContent ?? null,
      gone: data.filter((d) => d[5]).map((d) => d[1]),
    };
  });
  await pick('Newsletters');
  await page.waitForTimeout(2500);
  for (const [k, ms] of before) { await page.keyboard.press(k); await page.waitForTimeout(ms); }
  await pick('Receipts');
  await page.waitForTimeout(250);
  if (how === 'mouse') {
    // The row's own Archive button.
    const at = await page.evaluate(() => { const b = document.querySelector('#gb-snap tr.zA li.brq')?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; });
    if (!at) fails.push(`${tag}: no Archive button on the copy`);
    else {
      await page.mouse.move(at[0] - 100, at[1]);
      await page.mouse.move(...at, { steps: 3 });
      await page.mouse.click(...at);
    }
  } else await page.keyboard.press(how);
  await page.waitForTimeout(300);
  const now = await look();
  if (!now.copy || now.rows.length) fails.push(`${tag}: 0.3s after e ${JSON.stringify(now)}`);
  for (const a of after) {
    if (a.length > 1) await pick(a);
    else await page.keyboard.press(a);
    await page.waitForTimeout(300);
    const at = await look();
    if (!at.rows.length) fails.push(`${tag}: nothing on screen after ${a}`);
  }
  await page.waitForTimeout(4500);
  const end = await look();
  console.log(tag, JSON.stringify(end));
  if (JSON.stringify(end.gone.sort()) !== JSON.stringify(want.gone.sort())) fails.push(`${tag}: archived ${end.gone}, not ${want.gone}`);
  if (!end.lit?.includes(want.lit)) fails.push(`${tag}: ${end.lit} is lit, not ${want.lit}`);
  if (!end.rows.length) fails.push(`${tag}: an empty list`);
  await ctx.close();
}
await Promise.all([
  run('e', [], [], { gone: ['Receipt'], lit: 'No label' }),
  run('e, another bundle', [], ['Work'], { gone: ['Receipt'], lit: 'Work' }),
  run('e before, e, z', [['e', 1500]], ['z'], { gone: ['AI chips'], lit: 'Receipts' }),
]);
await Promise.all([
  run('d', [], [], { gone: ['Receipt'], lit: 'No label' }, 'd'),
  run('its Archive button', [], [], { gone: ['Receipt'], lit: 'No label' }, 'mouse'),
]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
