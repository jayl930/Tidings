// ↓ (Gmail's j) past the rows in sight: Gmail scrolls its list 330-400px in
// one frame to put the cursor row in the middle (QA Q139, live 2026-12-21).
// Jay picked: the same place, reached in a glide. No frame may carry more
// than a third of the way, and the list must end where Gmail put it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-jk-jump', '1'); localStorage.setItem('fake-more-news', '30'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  rows.forEach(r => r.classList.remove('btb'));
  rows[0].classList.add('btb'); rows[0].tabIndex = -1; rows[0].focus({ preventScroll: true });
  let sc = rows[0].parentElement;
  while (sc && sc !== document.body) { const o = getComputedStyle(sc).overflowY; if ((o === 'auto' || o === 'scroll') && sc.scrollHeight > sc.clientHeight) break; sc = sc.parentElement; }
  window.__sc = sc; sc.scrollTop = 0;
  window.__f = [];
  const tick = () => { window.__f.push(Math.round(sc.scrollTop)); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const rowH = await page.evaluate(() => Math.round(document.querySelector('div[role=main]:not(#gb-snap) tr.zA').getBoundingClientRect().height));
let jumped = false;
for (let i = 0; i < 40 && !jumped; i++) {
  await page.keyboard.press('j');
  await page.waitForTimeout(300);
  jumped = await page.evaluate(() => window.__sc.scrollTop > 0);
}
await page.waitForTimeout(500);
const r = await page.evaluate(() => {
  const f = window.__f; let big = 0;
  for (let i = 1; i < f.length; i++) big = Math.max(big, Math.abs(f[i] - f[i - 1]));
  const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb').getBoundingClientRect();
  const s = window.__sc.getBoundingClientRect();
  return { big, end: Math.round(window.__sc.scrollTop), goal: Math.round(window.__jkJumpTo ?? -1), inSight: c.top >= s.top && c.bottom <= s.bottom, steps: f.filter((v, i) => i && v !== f[i - 1]).length };
});
console.log('row', rowH, JSON.stringify(r));
if (!jumped) console.log('FAIL the list never scrolled');
if (r.big > r.goal / 3) console.log(`FAIL the list moved ${r.big}px of ${r.goal} in one frame`);
if (r.steps < 5) console.log(`FAIL the list moved in ${r.steps} frames, not a glide`);
if (Math.abs(r.end - r.goal) > 1) console.log(`FAIL the list ended at ${r.end}, Gmail put it at ${r.goal}`);
if (!r.inSight) console.log('FAIL the cursor row is out of sight');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
