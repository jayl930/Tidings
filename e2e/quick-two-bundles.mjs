// Click a bundle, then another before Gmail has the first one's list. The
// first one's label search misses a conversation (its newest email lacks the
// label), so we search it again by subject: that search won over the bundle
// clicked last, and the first one came back for good (2026-12-22, Q181).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, second) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-route-delay', '900'); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(5000);
  const at = (n) => page.evaluate((n) => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === n).getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; }, n);
  const state = () => page.evaluate(() => ({ on: document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on .name')?.textContent ?? null, hdr: document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent ?? null, snap: !!document.getElementById('gb-snap'), hash: decodeURIComponent(location.hash) }));
  const news = await at('Newsletters');
  await page.mouse.click(...(await at('Work')));
  await page.waitForTimeout(80);
  let want = 'Newsletters';
  if (second === 'click') await page.mouse.click(...news);
  else { await page.keyboard.press('ArrowLeft'); await page.keyboard.press(second); await page.waitForTimeout(40); want = (await state()).on; }
  const seen = [];
  for (let i = 0; i < 45; i++) { await page.waitForTimeout(100); const s = await state(); if (seen[seen.length - 1] !== s.on) seen.push(s.on); }
  const end = await state();
  console.log(name, JSON.stringify({ want, seen, end }));
  if (want === 'Work') console.log(`FAIL ${name}: test did not reach the case`);
  if (seen.join() !== want || end.hdr !== want || end.snap) console.log(`FAIL ${name}: ${want} was picked last and should stay, seen ${seen.join(', ')}`);
  // Back in the first one, its conversations are all there.
  await page.mouse.click(...(await at('Work')));
  await page.waitForTimeout(4500);
  const back = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent).length);
  if (back !== 2) console.log(`FAIL ${name}: Work should show both its conversations, it shows ${back}`);
  await ctx.close();
}
await Promise.all([run('click, click', 'click'), run('click, down arrow', 'ArrowDown')]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
