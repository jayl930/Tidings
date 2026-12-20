// Right split: an email open with a reply or forward box Gmail has not saved, then a click on another
// bundle. Gmail saved the box on the way and put back an old search ~150ms later: the list and header
// landed on the last search typed in the box, not on the bundle clicked (live 2026-12-20, Q102).
// Now the click first takes away the user's new box with nothing typed (Discard, as for ← in Q58), or
// waits for Gmail to save the typing, and then goes.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-reply-save', '1'); localStorage.setItem('fake-draft-bounce', '1'); });
await page.reload();
await page.waitForTimeout(4500);
const clickBundle = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n) || b.getAttribute('title')?.includes(n) || b.getAttribute('aria-label')?.includes(n)).click(), name);
const bundleNames = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.textContent.trim()));
const other = bundleNames.map((t) => t.replace(/\d+$/, '').trim()).find((t) => t && !/Newsletters|Home/.test(t));
if (!other) { console.log('FAIL setup: no second bundle', JSON.stringify(bundleNames)); process.exit(0); }

const openRow = async (i) => {
  await page.evaluate((i) => { const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[i].classList.add('btb'); }, i);
  await page.locator('div[role=main] tr.zA.btb').click();
  await page.waitForTimeout(900);
};

for (const [i, key, typing] of [[1, 'f', false], [2, 'r', false], [3, 'r', true]]) {
  await clickBundle('Newsletters');
  await page.waitForTimeout(2500);
  await openRow(i);
  await page.locator('div[role=main] .Nu.S3 h2.hP').click();
  await page.keyboard.press(key);
  await page.waitForTimeout(500);
  const boxed = await page.evaluate(() => !!document.querySelector('.fake-draft [contenteditable]'));
  if (!boxed) { console.log('FAIL setup:', key, 'did not open a reply box'); continue; }
  if (typing) {
    await page.click('.fake-draft [role=textbox]');
    await page.keyboard.type(' ab ab');
    await page.waitForTimeout(300);
  }
  const before = await page.evaluate(() => ({ b: window.__bounces || 0, d: window.__discards || 0 }));
  const want = other;
  await clickBundle(other);
  await page.waitForTimeout(typing ? 4500 : 2500);
  const s = await page.evaluate(() => ({ hash: location.hash, bounces: window.__bounces || 0, discards: window.__discards || 0 }));
  const label = `${key}${typing ? ' + typing' : ''} then a click on ${want}`;
  console.log(label, JSON.stringify({ hash: s.hash, bounces: s.bounces - before.b, discards: s.discards - before.d }));
  if (/old\+search/.test(s.hash)) console.log('FAIL', label, 'landed on an old search, not the bundle');
  else if (!/^#search\//.test(s.hash) || /Newsletters/i.test(decodeURIComponent(s.hash))) console.log('FAIL', label, 'did not go to the bundle', s.hash);
  if (!typing && s.discards - before.d !== 1) console.log('FAIL', label, 'the empty new box was not discarded');
}
if (errs.length) console.log('FAIL page errors', errs);
console.log('reply-bundle-click passed (unless FAIL above)');
await ctx.close();
