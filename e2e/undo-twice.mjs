// The same conversation deleted and brought back by Undo twice: the second
// time it stayed out of the bundle list (QA 2026-12-14, D37).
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
await page.waitForTimeout(2500);
const ids = () => page.evaluate(() => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none').map(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')));
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
const start = await ids();
const target = start[0];
const out = [];
for (let round = 1; round <= 2; round++) {
  // The cursor on the same conversation each time.
  await page.evaluate((id) => {
    document.querySelectorAll('tr.btb').forEach(r => r.classList.remove('btb'));
    [...document.querySelectorAll('tr.zA')].find(r => r.querySelector(`[data-thread-id="${id}"]`))?.classList.add('btb');
  }, target);
  await page.keyboard.press('#');
  await page.waitForTimeout(1200);
  const gone = !(await ids()).includes(target);
  await page.keyboard.press('z');
  await page.waitForTimeout(6000);
  const back = await ids();
  out.push({ round, gone, back: back.includes(target), n: back.length });
  if (!gone) console.log(`FAIL round ${round}: # did not delete the conversation`);
  if (!back.includes(target) || back.length !== start.length) console.log(`FAIL round ${round}: Undo did not bring the conversation back to the list`);
}
console.log(JSON.stringify({ n0: start.length, out }));
console.log('errors', errs);
await ctx.close();
