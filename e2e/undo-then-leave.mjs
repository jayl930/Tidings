// z, and another bundle at once. Reading, the email on its way back stood over
// the next bundle for seconds (Q244). And a z still waiting for Gmail's Undo
// (it never comes once the list is another) took back the e done 2s later in
// the next list (Q245). Both 2026-12-22.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, steps) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-label-menu': 1, 'fake-nav-closes': 1, 'fake-keep-place': 1, 'fake-click-empty': 150, 'fake-more-news': 20, 'fake-late-out': 1700, 'fake-label-out-ms': 900, 'fake-label-toast-ms': 250, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900, 'fake-undo-toast-late': 300 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (n) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => (b.title || b.getAttribute('aria-label') || b.textContent).includes(n)).click(), n);
  await bundle('Newsletters');
  await page.waitForTimeout(3500);
  const wait = (ms) => page.waitForTimeout(ms), press = (k) => page.keyboard.press(k);
  const cursor = () => page.evaluate(() => [...(document.getElementById('gb-snap') ?? document).querySelectorAll('tr.zA.btb')].find((r) => r.offsetParent)?.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop() ?? null);
  const archived = (id) => page.evaluate((i) => !!data[i][5], +id - 1000);
  const inNews = (id) => page.evaluate((i) => data[i][2].includes('Newsletters'), +id - 1000);
  await press('ArrowDown'); await wait(300);
  await steps({ page, bundle, wait, press, cursor, archived, inNews });
  await ctx.close();
}
await Promise.all([
  run('reading e z leave', async ({ page, bundle, wait, press }) => {
    await press('ArrowRight'); await wait(1200);
    await press('e'); await wait(400);
    await press('z'); await wait(100);
    const up = await page.evaluate(() => !!document.querySelector('#gb-pane-freeze'));
    await bundle('Work'); await wait(1200);
    const still = await page.evaluate(() => !!document.querySelector('#gb-pane-freeze'));
    console.log('reading e z leave', JSON.stringify({ up, still }));
    if (!up) console.log('FAIL no email on its way back: the test proves nothing');
    if (still) console.log('FAIL the email coming back stands over the next bundle');
  }),
  run('l, click, z, leave, e', async ({ page, bundle, wait, press, cursor, archived, inNews }) => {
    await press('l'); await wait(60);
    await page.keyboard.type('newsl', { delay: 15 });
    for (const k of ['Enter', 'Escape']) { await wait(40); await press(k); }
    await wait(20);
    const at = await page.evaluate(() => { const b = [...document.querySelectorAll('tr.zA')].filter((r) => r.offsetParent)[4].querySelector('[name]').getBoundingClientRect(); return [b.left + 5, b.top + b.height / 2]; });
    await page.mouse.click(...at); await wait(50);
    await press('z'); await wait(100);
    await bundle('Work'); await wait(80);
    await bundle('Newsletters'); await wait(150);
    // The e is for the row the cursor has in that bundle. On a busy machine the bundle is not up yet after
    // 150ms: there was no cursor to read, or it was still the one of the bundle before.
    let id = await cursor();
    for (let n = 0; n < 60 && !(id && (await inNews(id))); n++) { await wait(50); id = await cursor(); }
    await press('e'); await wait(4500);
    const gone = id && (await archived(id));
    console.log('l, click, z, leave, e', JSON.stringify({ id, gone }));
    if (!gone) console.log(`FAIL the e on ${id} was taken back by the z before it`);
  }),
]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
