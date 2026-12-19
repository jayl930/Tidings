// Right split: r on an email, type a few words, Esc out of the reply box, then ← (or Esc) at once.
// Gmail's u while the typing is not saved yet opened an empty New Message window and left the email
// open (live 2026-12-19, Q58). Now the close waits for Gmail's "Draft saved" and then closes.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-reply-save', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const state = () => page.evaluate(() => {
  const pane = document.querySelector('div[role=main] .Nu.S3');
  return {
    shown: pane?.querySelector('h2.hP')?.textContent ?? null,
    compose: window.__blankCompose || 0,
    status: pane?.querySelector('.fake-draft span.oG')?.textContent ?? null,
  };
});
const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));

for (const [i, key] of [[1, 'ArrowLeft'], [2, 'Escape']]) {
  await page.evaluate((n) => localStorage.setItem('fake-draft', n), names[i]);
  await page.evaluate((i) => { const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[i].classList.add('btb'); }, i);
  await page.locator('div[role=main] tr.zA.btb').click();
  await page.waitForTimeout(900);
  let s = await state();
  if (s.shown !== names[i]) { console.log('FAIL setup: the email did not open', JSON.stringify(s)); continue; }
  await page.click('.fake-draft [role=textbox]');
  await page.keyboard.type(' ab ab'); // no j, k, o, u, e: the fake Gmail's keys don't check for typing
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press(key);
  await page.waitForTimeout(500);
  s = await state();
  console.log(key, 'right after typing', JSON.stringify(s));
  if (s.compose) console.log('FAIL', key, 'right after typing in the reply opened an empty New Message window');
  // Gmail saves ~2s after the last key, ~1.6s after the key here: the email closes then, not at the 3.5s fallback.
  await page.waitForTimeout(1800);
  s = await state();
  console.log(key, 'after the save', JSON.stringify(s));
  if (s.shown) console.log('FAIL', key, 'right after typing in the reply did not close the email once Gmail saved it', JSON.stringify(s));
  await page.evaluate(() => { document.querySelectorAll('.fake-compose').forEach((c) => c.remove()); window.__blankCompose = 0; });
}

// r / f and nothing typed: Gmail never saves the empty box, so its u always opened the empty window (live 2026-12-19).
// Now the empty new box is discarded and the email closes at once.
const openRow = async (i) => {
  await page.evaluate((i) => { const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[i].classList.add('btb'); }, i);
  await page.locator('div[role=main] tr.zA.btb').click();
  await page.waitForTimeout(900);
};
await page.evaluate(() => localStorage.removeItem('fake-draft'));
for (const [i, open, key] of [[3, 'r', 'ArrowLeft'], [4, 'f', 'Escape']]) {
  await openRow(i);
  await page.locator('div[role=main] .Nu.S3 h2.hP').click();
  const before = await page.evaluate(() => { window.__blankCompose = 0; return window.__discards || 0; });
  await page.keyboard.press(open);
  await page.waitForTimeout(500);
  const boxed = await page.evaluate(() => !!document.querySelector('.fake-draft [contenteditable]'));
  if (!boxed) { console.log('FAIL setup:', open, 'did not open a reply box'); continue; }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.keyboard.press(key);
  await page.waitForTimeout(600);
  const s = await state();
  const discards = await page.evaluate(() => window.__discards || 0);
  console.log(open, 'then', key, 'with nothing typed', JSON.stringify({ ...s, discards: discards - before }));
  if (s.compose) console.log('FAIL', open, 'then', key, 'with nothing typed opened an empty New Message window');
  if (s.shown) console.log('FAIL', open, 'then', key, 'with nothing typed did not close the email');
  await page.evaluate(() => { document.querySelectorAll('.fake-compose').forEach((c) => c.remove()); window.__blankCompose = 0; });
}

// A saved draft that opens with its email, nothing typed: ← closes at once and the draft is never discarded.
const names2 = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate((n) => localStorage.setItem('fake-draft', n), names2[5]);
await openRow(5);
await page.locator('div[role=main] .Nu.S3 h2.hP').click();
const d0 = await page.evaluate(() => window.__discards || 0);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
{
  const s = await state();
  const discards = (await page.evaluate(() => window.__discards || 0)) - d0;
  console.log('saved draft', JSON.stringify({ ...s, discards }));
  if (discards) console.log('FAIL ← discarded a saved draft');
  if (s.shown) console.log('FAIL ← on an email with a saved draft did not close it at once');
}

// No typing: ← closes at once, as before.
await page.evaluate(() => localStorage.removeItem('fake-draft'));
await page.locator('div[role=main] tr.zA').filter({ visible: true }).nth(3).click();
await page.waitForTimeout(900);
await page.locator('div[role=main] .Nu.S3 h2.hP').click();
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
const s = await state();
console.log('no typing', JSON.stringify(s));
if (s.shown) console.log('FAIL ← with no reply typing did not close the email at once');

console.log('errors', JSON.stringify(errs));
await ctx.close();
