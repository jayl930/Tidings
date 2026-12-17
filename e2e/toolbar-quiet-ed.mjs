// e and d on a row in a bundle never show Gmail's bulk toolbar (Jay
// 2026-12-17): Gmail needs the row ticked (x) to act, and while it is ticked
// Gmail's list toolbar swaps to its bulk actions (Archive, Spam, Delete...).
// Live those icons showed above the list for ~0.7s on every e and d. Every
// frame (sampled before paint) from the key until the row is gone, the
// toolbar on screen is the plain one. Also e twice fast, and e on the last
// row (the whole bundle: select all).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
// Gmail as seen live: the toolbar ([gh=tm]) swaps to bulk actions while any row is ticked.
const extra = `<script>
new MutationObserver(()=>{const any=!!document.querySelector('div[role=main]:not([id]) tr.zA [role=checkbox][aria-checked=true]');const n=document.getElementById('tbn'),b=document.getElementById('tbb');if(n&&b){n.style.display=any?'none':'';b.style.display=any?'':'none'}}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-checked']});
</script>`;
const fixture = fs.readFileSync(process.argv[3], 'utf8')
  .replace('<div role="main">', '<div role="main"><div gh="tm" class="G-atb" style="height:40px;line-height:40px"><span id="tbn">TB-NORMAL</span><span id="tbb" style="display:none">TB-BULK</span></div>')
  .replace('</body>', extra + '</body>');
const errs = [];
const fail = (...a) => console.log('FAIL', ...a);

const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1400, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => localStorage.setItem('fake-more-news', '6'));
const page = await ctx.newPage();
page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
const open = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const names = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent));
console.log('bundles', names.join(' '));

await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px';
  document.body.append(probe);
  window.__frames = [];
  window.__rec = false;
  new ResizeObserver(() => {
    if (!window.__rec) return;
    const real = document.querySelector('div[role="main"]:not([id]) [gh="tm"]');
    const realShown = real && getComputedStyle(real).visibility !== 'hidden';
    const snap = document.getElementById('gb-snap-tb');
    const cover = document.getElementById('gb-lp-tb');
    const seen = realShown ? real.innerText.trim() : (cover?.innerText.trim() ?? snap?.innerText.trim() ?? '(none)');
    window.__frames.push({ cover: !!cover, cls: document.body.classList.contains('gb-tb-cover'), vis: real && getComputedStyle(real).visibility, ticked: !!document.querySelector('div[role="main"]:not([id]) tr.zA [role=checkbox][aria-checked=true]'), bar: seen });
  }).observe(probe);
  let w = 1;
  const tick = () => { w = w === 1 ? 2 : 1; probe.style.width = w + 'px'; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const focusRow = () => page.evaluate(() => { const r = document.querySelector('div[role="main"]:not([id]) tr.zA.btb') ?? document.querySelector('div[role="main"]:not([id]) tr.zA'); r.tabIndex = -1; r.focus(); });
const rows = () => page.evaluate(() => document.querySelectorAll('div[role="main"]:not([id]) tr.zA').length);

async function check(label, keys, wait = 1500) {
  await focusRow();
  const before = await rows();
  await page.evaluate(() => { window.__frames = []; window.__rec = true; });
  for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(60); }
  await page.waitForTimeout(wait);
  const frames = await page.evaluate(() => { window.__rec = false; return window.__frames; });
  const ticked = frames.filter(f => f.ticked).length;
  const bad = frames.filter(f => f.bar.includes('TB-BULK') || f.bar === '(none)');
  const after = await rows();
  console.log(`${label}: rows ${before} -> ${after}, ${frames.length} frames, ${ticked} ticked, bulk/no toolbar ${bad.length}`);
  if (!ticked) fail(`test setup: no row was ticked (${label})`);
  if (bad.length) fail(`Gmail's bulk toolbar (or no toolbar) showed in ${bad.length} frames (${label})`, JSON.stringify(bad[0]));
  const end = await page.evaluate(() => ({ cover: !!document.getElementById('gb-lp-tb'), cls: document.body.classList.contains('gb-tb-cover') }));
  if (end.cover || end.cls) fail(`toolbar copy left behind (${label})`, JSON.stringify(end));
}

await open('Newsletters');
await page.waitForTimeout(2500);
await check('e', ['e']);
await check('d', ['d']);
await check('e e fast', ['e', 'e']);
// The last rows: the last e clears the bundle (select all, then on to the next one).
for (let i = 0; i < 10 && (await rows()) > 1; i++) { await focusRow(); await page.keyboard.press('e'); await page.waitForTimeout(900); }
if ((await rows()) === 1) await check('e on the last row', ['e'], 3500);
else fail('could not get down to one row', await rows());
console.log('errors', errs);
await ctx.close();
