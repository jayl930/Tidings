// Gmail draws some views in another container than the one shown before
// (Home's search after a bundle, live 2026-12-13), then rewrites Home's row
// classes when its cursor moves. The watcher must follow the list into its
// new container, or Home's rows stay flat, without their sections, until a
// 2s check (QA 2026-12-13: Home showed a plain list, then the cards).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Home's default sections need starred rows and the Inbox chip (as in e2e/home.mjs).
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td><div class="ar as">${d[2]')
  // Gmail's views each sit in their own container: the list starts in v1.
  .replace('<div class="col"><div role="main">', '<div class="col"><div class="v1"><div class="g1"><div role="main">');
if (!fixture.includes('class="v1"')) { console.log('FAIL fixture layout changed (test setup)'); process.exit(0); }
fixture = fixture.replace(/(<div class="col"><div class="v1"><div class="g1"><div role="main">[\s\S]*?id="rd">[\s\S]*?<\/div>)<\/div>/, '$1</div></div></div>');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const click = (i) => page.evaluate((i) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][i].click(), i);
await click(0); // Home
await page.waitForTimeout(3800);
const on = await page.evaluate(() => document.querySelectorAll('tr.zA.gbh-row').length);
// Gmail moves the list to a new view container, outside the one watched...
await page.evaluate(() => {
  const main = document.querySelector('div[role=main]:not(#gb-snap):not(#gb-snap-tb)');
  const v2 = document.createElement('div'); v2.className = 'v2';
  const g2 = document.createElement('div'); g2.className = 'g2';
  v2.append(g2);
  document.querySelector('.col').append(v2);
  g2.append(main);
});
await page.waitForTimeout(300);
// ...and rewrites its rows' classes (as when its cursor moves).
const back = await page.evaluate(async () => {
  for (const r of document.querySelectorAll('tr.zA')) r.className = r.className.replace(/\bgbh-\S+/g, '').trim();
  const t0 = performance.now();
  while (performance.now() - t0 < 1000) {
    await new Promise((r) => requestAnimationFrame(r));
    if (document.querySelectorAll('tr.zA.gbh-row').length) return Math.round(performance.now() - t0);
  }
  return -1;
});
console.log('home rows in sections', on, 'sections back after', back, 'ms');
if (!on) console.log('FAIL Home had no sections (test setup)');
if (back < 0 || back > 100) console.log('FAIL Home rows stayed flat after Gmail redrew them in a new container');
console.log('errors', JSON.stringify(errs));
await ctx.close();
