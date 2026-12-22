// Right split, the next email unread: Gmail offers Undo 0.8-1.8s after e, but
// our mark as read of the next email went out at 0.3s and its own "Undo" came
// first. A z then took that one: the read was undone and the email stayed
// archived (2026-12-22, Q193). Also e right after an email was marked.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-undo-offer-ms', '1200'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[0].classList.add('btb'); rows[0].focus(); });
const shown = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.dataset.threadPermId ?? null);
const gone = () => page.evaluate(() => data.map((d, i) => (d[5] ? 'thread-f:' + (1000 + i) : '')).filter(Boolean));
const start = await gone();
// [ms from opening the email to e, ms from e to z]
for (const [read, z] of [[1200, 700], [1200, 1100], [330, 250], [330, 900]]) {
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(read);
  const mail = await shown();
  await page.keyboard.press('e');
  await page.waitForTimeout(z);
  const during = (await gone()).filter(x => !start.includes(x));
  await page.keyboard.press('z');
  await page.waitForTimeout(3500);
  const left = (await gone()).filter(x => !start.includes(x));
  console.log(`e ${read}ms after opening, z ${z}ms later:`, 'read', mail, '| archived', JSON.stringify(during), '| after z', JSON.stringify(left));
  if (!mail || !during.length) console.log('FAIL e archived nothing: the test proves nothing');
  if (left.length) console.log('FAIL z did not bring the archived email back');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(500);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
