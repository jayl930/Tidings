// Up and down in the panel: the highlighted bundle, the header and the list
// must end on the same bundle (Jay 2026-12-17: list and header on one bundle,
// the panel's highlight on the one above). Steps land around the 200ms wait
// before Gmail is sent, with Gmail slow to draw, as on real Gmail.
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
await page.waitForTimeout(2000);
const names = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map((b) => b.querySelector('.name')?.textContent?.trim() ?? b.textContent.trim()));
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
for (const n of ['Newsletters', 'Work', 'Receipts']) { await click(n); await page.waitForTimeout(2500); }
const state = () => page.evaluate(() => {
  const root = document.querySelector('gmail-bundles-panel').shadowRoot;
  const on = root.querySelector('.bun[aria-selected="true"]');
  return {
    hdr: document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '',
    on: on?.querySelector('.name')?.textContent?.trim() ?? on?.textContent?.trim() ?? '',
    hash: decodeURIComponent(location.hash),
    focused: root.activeElement?.classList.contains('list') ?? false,
  };
});
let fails = 0;
const patterns = [
  [['ArrowDown', 250], ['ArrowUp', 0]],
  [['ArrowDown', 190], ['ArrowUp', 0]],
  [['ArrowDown', 210], ['ArrowUp', 0]],
  [['ArrowDown', 400], ['ArrowUp', 0]],
  [['ArrowDown', 600], ['ArrowUp', 0]],
  [['ArrowUp', 230], ['ArrowDown', 30], ['ArrowDown', 0]],
  [['ArrowDown', 230], ['ArrowDown', 230], ['ArrowUp', 230], ['ArrowUp', 0]],
];
for (const delay of process.env.QUICK ? [] : [400]) {
  await page.evaluate((d) => (d ? localStorage.setItem('fake-route-delay', String(d)) : localStorage.removeItem('fake-route-delay')), delay);
  for (const p of patterns) {
    await click('Work'); await page.waitForTimeout(2500);
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(400);
    for (const [k, w] of p) { await page.keyboard.press(k); if (w) await page.waitForTimeout(w); }
    await page.waitForTimeout(3500);
    const s = await state();
    const hashWord = (n) => n && s.hash.toLowerCase().includes(n.toLowerCase().split(/\s/)[0]);
    const ok = s.hdr === s.on && hashWord(s.on);
    if (!ok) fails++;
    console.log(ok ? 'ok  ' : 'FAIL', 'delay', delay, JSON.stringify(p), JSON.stringify(s));
  }
}
// Gmail puts the list before back after the user stopped on a bundle: the panel goes there again, or at
// least never highlights a bundle other than the one on screen.
for (const p of [[['ArrowDown', 0]], [['ArrowUp', 0]], [['ArrowDown', 120], ['ArrowDown', 0]]]) {
  await page.evaluate(() => localStorage.setItem('fake-route-delay', '400'));
  await click('Work'); await page.waitForTimeout(2500);
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(400);
  await page.evaluate(() => { localStorage.setItem('fake-late-hash', 'armed'); localStorage.setItem('fake-late-ms', '1200'); });
  for (const [k, w] of p) { await page.keyboard.press(k); if (w) await page.waitForTimeout(w); }
  await page.waitForTimeout(4500);
  const s = await state();
  const late = await page.evaluate(() => localStorage.getItem('fake-late-hash'));
  await page.evaluate(() => localStorage.removeItem('fake-late-hash'));
  const hashWord = (n) => n && s.hash.toLowerCase().includes(n.toLowerCase().split(/\s/)[0]);
  const ok = s.hdr === s.on && hashWord(s.on) && s.on !== 'Work';
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', 'late hash', late, JSON.stringify(p), JSON.stringify(s));
}
console.log(fails ? `FAIL panel highlight and list out of step ${fails} times` : 'all in step');
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log('errors', JSON.stringify(errs));
await ctx.close();
