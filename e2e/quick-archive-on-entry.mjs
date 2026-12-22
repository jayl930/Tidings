// Back in a bundle, two rows archived with their Archive buttons before Gmail
// has drawn its list again. The first read never showed them, so the search
// seemed to have missed them: the bundle was searched again by subject and
// its list stood still for 3s (2026-12-22, Q182).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '16'); localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-row-button-ms', '400'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
const at = (n) => page.evaluate((n) => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === n).getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; }, n);
const state = () => page.evaluate(() => ({ rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset)).length, snap: !!document.getElementById('gb-snap'), hash: decodeURIComponent(location.hash), count: [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters')?.textContent.replace(/\D/g, '') }));
const outRows = () => page.evaluate(() => document.querySelectorAll('tr.zA[data-gb-out]').length);
// The rows may still be gliding up for the one before: again if the click fell beside the button.
const archive = async () => {
  const had = await outRows();
  for (let i = 0; i < 5 && (await outRows()) <= had; i++) {
    const p = await page.evaluate(() => { const rs = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset) && r.getBoundingClientRect().top > 130); const b = rs[1].querySelector('li.brq').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await page.mouse.click(...p);
  }
};
const news = await at('Newsletters'), work = await at('Work');
await page.mouse.click(...work);
await page.waitForTimeout(2500);
await page.mouse.click(...news);
await page.waitForTimeout(2500);
const before = await state();
// Gmail is busy loading this list again (the same search, spelled anew), so the next click waits its turn.
await page.evaluate(() => { location.hash += '++'; });
await page.waitForTimeout(3500);
await page.mouse.click(...news);
await page.waitForTimeout(2000);
// On to another bundle and straight back: Gmail still shows this one's rows.
await page.mouse.click(...work);
await page.waitForTimeout(60);
await page.mouse.click(...news);
await page.waitForTimeout(180);
await archive();
await page.waitForTimeout(120);
await archive();
const seen = [];
for (let i = 0; i < 50; i++) { await page.waitForTimeout(100); seen.push(await state()); }
const end = seen[seen.length - 1];
const bySubject = seen.filter((s) => /subject:/.test(s.hash) && /newsletters/.test(s.hash)).length;
const copyMs = seen.filter((s) => s.snap).length * 100;
console.log(JSON.stringify({ before, end, bySubject, copyMs }));
if (end.rows !== before.rows - 2) console.log(`FAIL ${before.rows - end.rows} rows went, 2 were archived`);
if (+end.count !== before.rows - 2) console.log(`FAIL the panel counts ${end.count}, the list has ${end.rows}`);
if (bySubject) console.log('FAIL an archived conversation was searched for by subject');
if (copyMs > 1200) console.log(`FAIL the list stood still for ${copyMs}ms`);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
process.exit(0);
