// ↓ while reading in the right split puts up a still copy of the email and
// slides the list's cursor. It read the page after each change: the page was
// styled anew six times inside one ↓ (Q200, 2026-12-22), ~80ms each in real
// Gmail at its worst. The copy and the cursor still stand where they did.
// The same for e on a row of the list: four times, now two.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1440, height: 900 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-more-news': 40, 'fake-split': 1, 'fake-split-read': 1 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(2000);
const cdp = await ctx.newCDPSession(page);
const ev = []; cdp.on('Tracing.dataCollected', d => ev.push(...d.value));
const subject = () => page.evaluate(() => [...document.querySelectorAll('div[role="main"] h2.hP')].find(h => h.getBoundingClientRect().height > 0)?.textContent ?? null);
/** Press the key; how often the page was styled anew while it was handled (-1: no such key in the trace). */
async function stylesIn(key, wait) {
  ev.length = 0;
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline' });
  await page.keyboard.press(key);
  await page.waitForTimeout(wait);
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  const own = ev.filter(e => e.name === 'EventDispatch' && e.args?.data?.type === 'keydown').sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0))[0];
  return own ? ev.filter(e => e.name === 'UpdateLayoutTree' && e.ts >= own.ts && e.ts <= own.ts + own.dur).length : -1;
}
for (let k = 0; k < 2; k++) {
  const was = await subject();
  // Where the cursor's sliding copy ends: exactly on the new row.
  await page.evaluate(() => {
    window.__end = null;
    const t0 = performance.now();
    const step = () => {
      const c = document.querySelector('.gb-cursor-copy');
      const row = [...document.querySelectorAll('div[role="main"] tr.zA.btb')].find(r => r.getBoundingClientRect().height > 0);
      const a = c?.getAnimations()[0];
      if (c && row && a) {
        const at = a.currentTime; a.pause(); a.currentTime = 149.9;
        window.__end = c.getBoundingClientRect().toJSON(); // Gmail's cursor may not have moved yet
        a.currentTime = at; a.play();
      } else if (performance.now() - t0 < 1000) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const styles = await stylesIn('ArrowDown', 900);
  const off = await page.evaluate(() => {
    const x = window.__end, y = [...document.querySelectorAll('div[role="main"] tr.zA.btb')].find(r => r.getBoundingClientRect().height > 0)?.getBoundingClientRect();
    return x && y && [Math.round(x.top - y.top), Math.round(x.left - y.left), Math.round(x.height - y.height)];
  }), now = await subject();
  console.log(`down ${k + 1}: ${was} -> ${now} | styled inside the key ${styles} times | cursor copy off by ${JSON.stringify(off)}`);
  if (styles < 0 || !now || now === was) console.log('FAIL the next email did not open: the test proves nothing');
  if (styles > 2) console.log('FAIL the page is styled anew more than twice for one key');
  if (!off || off.some(n => Math.abs(n) > 1)) console.log('FAIL the cursor does not slide onto the new row');
}
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(2000);
const count = () => page.evaluate(() => [...document.querySelectorAll('div[role="main"] tr.zA')].filter(r => r.getBoundingClientRect().height > 0).length);
const rows = await count(), eStyles = await stylesIn('e', 2000), left = await count();
console.log(`e: ${rows} -> ${left} rows | styled inside the key ${eStyles} times`);
if (eStyles < 0 || left !== rows - 1) console.log('FAIL no row left: the test proves nothing');
if (eStyles > 2) console.log('FAIL the page is styled anew more than twice for one e');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
