// x ↓ x e on a bundle's copy, before Gmail has its list (~2s live): the ticked
// rows stood there with no answer, a bundle picked meanwhile lost the e, and the
// next e was lost with it (2026-12-22, Q254). They leave the copy at once, Gmail
// takes them out in one go, and z before that brings both back.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, after) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 5, 'fake-label-menu': 1, 'fake-route-delay': 1700 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(t)).click(), t);
  const look = () => page.evaluate(() => {
    const snap = document.getElementById('gb-snap');
    const rows = [...(snap ?? document).querySelectorAll('tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset) && !('gbLeft' in r.dataset));
    return { copy: !!snap, ids: rows.map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()), ticked: rows.filter((r) => r.classList.contains('x7')).length };
  });
  await bundle('Newsletters');
  await page.waitForTimeout(3500);
  await bundle('Work');
  await page.waitForTimeout(3500);
  const was = (await (await bundle('Newsletters'), page.waitForSelector('#gb-snap tr.zA').then(look))).ids;
  for (const k of ['x', 'ArrowDown', 'x', 'e']) { await page.waitForTimeout(80); await page.keyboard.press(k); }
  await page.waitForTimeout(100);
  const soon = await look();
  if (after === 'away') { await bundle('Work'); await page.waitForTimeout(4000); await bundle('Newsletters'); }
  else if (after) await page.keyboard.press(after);
  await page.waitForTimeout(5500);
  const now = await look(), left = was.filter((x) => !now.ids.includes(x)).join();
  console.log(name, JSON.stringify({ was, soon, now }));
  if (!soon.copy) console.log(`FAIL ${name}: the copy had gone: the test proves nothing`);
  if (was.filter((x) => !soon.ids.includes(x)).join() !== was.slice(0, 2).join()) console.log(`FAIL ${name}: the ticked rows did not leave at once`);
  const want = after === 'z' ? '' : was.slice(0, after === 'e' ? 3 : 2).join();
  if (left !== want) console.log(`FAIL ${name}: "${left}" left the list, not "${want}"`);
  if (after === 'z' && now.ticked) console.log(`FAIL ${name}: ${now.ticked} still ticked`);
  await ctx.close();
}
await Promise.all([run('x ↓ x e', ''), run('x ↓ x e, another bundle', 'away'), run('x ↓ x e z', 'z'), run('x ↓ x e e', 'e')]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
