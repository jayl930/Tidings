// Right split, an email open, a click on another row: Gmail empties the pane
// and shows the clicked email ~65ms later. The pane flashed white for those
// frames (QA 2026-12-18, Q17). The open email must stay on screen until the
// clicked one is in, and then the clicked one shows.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-click-empty', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);

const rowAt = (i) => page.locator('div[role=main] #tb tr.zA').nth(i).locator('.yW');
const idOf = (i) => page.evaluate((i) => document.querySelectorAll('div[role=main] #tb tr.zA')[i]?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').slice(1), i);
const shown = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3 h2.hP')].find(h => h.getBoundingClientRect().width > 0)?.dataset.threadPermId ?? null);

await rowAt(0).click();
await page.waitForTimeout(1500);
const first = await shown();
console.log('first email', first, 'row 0', await idOf(0));
if (!first) console.log('FAIL no email opened on the first click');

let bad = 0;
for (const i of [1, 0, 1, 0]) {
  const want = await idOf(i);
  await page.evaluate(() => {
    window.__f = [];
    const tick = () => {
      const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.getBoundingClientRect().width > 0);
      const h = pane?.querySelector('h2.hP');
      window.__f.push(!pane ? 'none' : h ? 'e' : document.getElementById('gb-pane-freeze') ? 'c' : '_');
      if (window.__f.length < 60) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await rowAt(i).click();
  await page.waitForTimeout(1200);
  const f = await page.evaluate(() => window.__f.join(''));
  const now = await shown();
  const cover = await page.evaluate(() => !!document.getElementById('gb-pane-freeze'));
  const blank = (f.match(/_/g) ?? []).length;
  console.log(`row ${i}: frames ${f.replace(/(.)\1+/g, (m, c) => c + m.length)} shown ${now === want ? 'clicked' : now}, cover left ${cover}`);
  if (blank) { bad++; console.log(`FAIL the pane showed with no email for ${blank} frames on a row click`); }
  if (now !== want) console.log('FAIL the clicked email did not show');
  if (cover) console.log('FAIL the still copy stayed after the clicked email came');
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
