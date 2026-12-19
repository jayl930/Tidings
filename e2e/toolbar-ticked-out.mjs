// Rows ticked by hand, then e: they slide out at once, but Gmail keeps them
// ticked ~1.3s more, and its list toolbar kept its bulk actions over a list
// with no tick in it; a click on Refresh there hit Archive (QA Q74, live
// 2026-12-19). Once every ticked row is out, the toolbar on screen is the
// plain one (sampled before paint), and the copy goes when Gmail drops them.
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
await ctx.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-archive-delay', '1300'); });
const page = await ctx.newPage();
page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).display !== 'none').map(r => r.querySelector('[name]').getAttribute('name')));
const before = await rows();
const picked = [before[1], before[2]];
await page.evaluate((names) => {
  for (const r of document.querySelectorAll('div[role=main]:not([id]) tr.zA')) if (names.includes(r.querySelector('[name]').getAttribute('name'))) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
}, picked);
await page.waitForTimeout(300);
await page.evaluate((p) => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px';
  document.body.append(probe);
  window.__frames = []; const t0 = performance.now(); let w = 1;
  const find = (name) => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === name);
  const shown = (r) => !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5;
  new ResizeObserver(() => {
    const real = document.querySelector('div[role="main"]:not([id]) [gh="tm"]');
    const realShown = real && getComputedStyle(real).visibility !== 'hidden';
    const cover = document.getElementById('gb-lp-tb');
    const bar = realShown ? real.innerText.trim() : (cover?.innerText.trim() ?? '(none)');
    const ticked = !!document.querySelector('div[role="main"]:not([id]) tr.zA [role=checkbox][aria-checked=true]');
    window.__frames.push({ t: Math.round(performance.now() - t0), ticked, anyShown: p.some((x) => shown(find(x))), bar });
  }).observe(probe);
  const tick = () => { w = w === 1 ? 2 : 1; probe.style.width = w + 'px'; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}, picked);
await page.keyboard.press('e');
await page.waitForTimeout(3000);
const frames = await page.evaluate(() => window.__frames);
const outTicked = frames.filter(f => f.ticked && !f.anyShown);
const bad = outTicked.filter(f => f.bar !== 'TB-NORMAL');
const end = await page.evaluate(() => ({ cover: !!document.getElementById('gb-lp-tb'), cls: document.body.classList.contains('gb-tb-cover') }));
const after = await rows();
console.log('ticked', JSON.stringify(picked), 'rows', before.length, '->', after.length, 'frames', frames.length, 'out but still ticked', outTicked.length, 'of them bulk toolbar', bad.length);
if (outTicked.length < 10) fail('test setup: Gmail did not keep the rows ticked after they went out');
if (bad.length) fail('Gmail\'s bulk toolbar showed over a list with no tick', JSON.stringify(bad[0]));
if (frames.some(f => f.bar === '(none)')) fail('a frame with no toolbar');
if (end.cover || end.cls) fail('toolbar copy left behind', JSON.stringify(end));
if (after.length !== before.length - 2) fail('the two rows should be gone');
await page.keyboard.press('z');
await page.waitForTimeout(2500);
const back = await rows();
if (picked.some((p) => !back.includes(p))) fail('Undo did not bring the rows back');
console.log('errors', errs);
if (errs.length) fail('page errors');
await ctx.close();
