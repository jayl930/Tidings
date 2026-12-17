// → (and Enter) open an email right after a click entry, even when Gmail's new
// list has no cursor row (live QA 2026-12-17, X1: after clicking a bundle,
// above all with an email open, → did nothing until ↓). Gmail's j makes a
// cursor on the first row of such a list; then o opens it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };

const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent);
  const pane = document.querySelector('div[role=main] .Nu.S3');
  const rd = document.getElementById('rd');
  return {
    cur: rows.findIndex(r => r.classList.contains('btb')),
    first: rows[0]?.querySelector('[name]')?.getAttribute('name') ?? null,
    shown: pane ? (pane.querySelector('h2.hP')?.textContent ?? null) : (rd && getComputedStyle(rd).display !== 'none' ? 'rd' : null),
  };
});

for (const split of [true, false]) {
  for (const key of ['ArrowRight', 'Enter']) {
    await page.goto('https://mail.google.com/mail/u/0/#inbox');
    await page.evaluate((split) => {
      localStorage.clear();
      if (split) localStorage.setItem('fake-split', '1');
      localStorage.setItem('fake-no-cursor', '1');
    }, split);
    await page.reload();
    await page.waitForTimeout(4000);
    await click('Newsletters');
    await page.waitForTimeout(3800);
    const before = await state();
    if (before.cur !== -1 || before.shown) fail(`${split ? 'split' : 'no split'} ${key}: setup wrong ${JSON.stringify(before)}`);
    await page.keyboard.press(key);
    await page.waitForTimeout(800);
    const after = await state();
    console.log(split ? 'split' : 'no split', key, JSON.stringify({ before, after }));
    if (after.cur !== 0) fail(`${split ? 'split' : 'no split'} ${key}: cursor not on the first row (${after.cur})`);
    if (!after.shown) fail(`${split ? 'split' : 'no split'} ${key}: no email opened`);
    else if (split && after.shown !== after.first) fail(`split ${key}: opened ${after.shown}, not the first row ${after.first}`);
  }
}

// With a cursor (the usual case) → still opens the cursor row only, no extra j.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('fake-split', '1'); });
await page.reload();
await page.waitForTimeout(4000);
await click('Newsletters');
await page.waitForTimeout(3800);
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(300);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
const usual = await state();
console.log('with cursor', JSON.stringify(usual));
if (usual.cur !== 1 || !usual.shown) fail(`with a cursor: → should open row 2 (${JSON.stringify(usual)})`);

// → pressed right after clicking a bundle while an email is open: no snapshot
// stands in, Gmail's list is still loading (live 2026-12-17: Gmail took the
// key and nothing opened). It opens once the list is in.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('fake-split', '1'); });
await page.reload();
await page.waitForTimeout(4000);
await click('Newsletters');
await page.waitForTimeout(3800);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
const reading = await state();
if (!reading.shown) fail(`setup: no email open before the click (${JSON.stringify(reading)})`);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '1200'));
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun.label')].find(b => !b.classList.contains('on')).click());
await page.waitForTimeout(250);
const mid = await state();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(2500);
const early = await state();
console.log('early →', JSON.stringify({ reading, mid, early }));
if (!early.shown || early.shown !== early.first) fail(`→ during the load: ${JSON.stringify(early)}`);

// l, e and d after a click entry on a list with no cursor (live 2026-12-17:
// l did nothing until ↓). The list comes late, so focus is on the page.
const entry = async () => {
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('fake-no-cursor', '1'); });
  await page.reload();
  await page.waitForTimeout(4000);
  await page.evaluate(() => localStorage.setItem('fake-route-delay', '800'));
  await click('Newsletters');
  await page.waitForTimeout(3800);
  return page.evaluate(() => ({ cur: [...document.querySelectorAll('div[role=main] tr.zA')].findIndex(r => r.classList.contains('btb')), act: document.activeElement?.tagName, n: document.querySelectorAll('div[role=main] tr.zA').length, first: document.querySelector('div[role=main] tr.zA .bog')?.textContent }));
};
let st = await entry();
await page.keyboard.press('l');
await page.waitForTimeout(400);
const lp = await page.evaluate(() => document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp-ctx')?.textContent ?? null);
console.log('l', JSON.stringify({ st, lp }));
if (!lp) fail('l after a click entry: no picker');
else if (!lp.includes(st.first)) fail(`l should label the first row (${st.first}), names ${lp}`);
await page.keyboard.press('Escape');
for (const key of ['e', 'd']) {
  st = await entry();
  await page.keyboard.press(key);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => ({ n: document.querySelectorAll('div[role=main] tr.zA').length, first: document.querySelector('div[role=main] tr.zA .bog')?.textContent }));
  console.log(key, JSON.stringify({ st, after }));
  if (after.n !== st.n - 1 || after.first === st.first) fail(`${key} after a click entry should take the first row out (${JSON.stringify({ st, after })})`);
}

console.log(fails ? `${fails} failed` : 'ok');
console.log('errors', errs);
await page.evaluate(() => localStorage.clear());
await ctx.close();
