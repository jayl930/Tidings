// Rows ticked by hand, then e (or Gmail's toolbar Archive): Gmail does it, and
// in a bundle kept the rows on screen ~0.9s before they popped out and the
// rows below jumped up two rows (QA Q20, 2026-12-18). They must slide out at
// once, the rest close up, and Undo bring them back.
// 'toolbar': Gmail's list toolbar with no email open carries gh="mtb" (vertical
// split, live 2026-12-22): its Archive was taken for the open email's and did
// nothing, so the rows stayed 1.6s and popped (QA Q145).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
// The list toolbar as live: div[gh=mtb] with Archive (act=7); Gmail archives the ticked rows (an untrusted e here).
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace('</body>', `<script>
addEventListener('DOMContentLoaded',()=>{const tb=document.createElement('div');tb.setAttribute('gh','mtb');tb.style.cssText='position:fixed;left:300px;top:2px;z-index:5';tb.innerHTML='<div id="fake-list-archive" act="7" role="button" aria-label="Archive" style="width:24px;height:24px;background:#bbb"></div>';tb.addEventListener('click',()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'e',keyCode:69,bubbles:true})));document.body.append(tb)});
</script></body>`);
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '4'); localStorage.setItem('fake-archive-delay', '850'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).display !== 'none').map(r => r.querySelector('[name]').getAttribute('name')));
// m (Mute) and ! (Report spam) take the rows out of the inbox as e does (live 2026-12-18, Q40).
for (const key of ['e', 'm', '!', 'toolbar']) {
  const before = await rows();
  const picked = [before[1], before[2]], below = before[3];
  await page.evaluate((names) => {
    for (const r of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')) if (names.includes(r.querySelector('[name]').getAttribute('name'))) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
  }, picked);
  await page.evaluate(([p, n]) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    // (Timed from the key as the page gets it, not from here: on a busy machine a quarter of a second can lie between the two.)
    window.__s = []; let t0 = performance.now(), f = 0;
    const began = () => { t0 = performance.now(); window.__s.length = 0; };
    for (const type of ['keydown', 'mousedown']) addEventListener(type, began, { capture: true, once: true });
    const find = (name) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === name);
    const shown = (r) => !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5;
    new ResizeObserver(() => {
      const m = find(n);
      window.__s.push([Math.round(performance.now() - t0), p.some((x) => shown(find(x))), m ? Math.round(m.getBoundingClientRect().top) : null]);
    }).observe(probe);
    const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 1700) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, [picked, below]);
  if (key === 'toolbar') await page.click('#fake-list-archive'); else await page.keyboard.press(key);
  await page.waitForTimeout(1900);
  const s = await page.evaluate(() => window.__s);
  const shownLate = s.filter(([t, v]) => t > 300 && t < 800 && v).length;
  const looked = s.filter(([t]) => t > 300 && t < 800).length;
  // (The largest step from one frame to the next, and whether one was too large for the time between them: a machine that leaves frames out shows a glide in larger steps, about 1 px a millisecond.)
  let step = 0, jumped = false;
  for (let i = 1; i < s.length; i++) {
    if (s[i][2] == null || s[i - 1][2] == null) continue;
    const by = Math.abs(s[i][2] - s[i - 1][2]);
    step = Math.max(step, by);
    if (by > 40 && by > 2 * (s[i][0] - s[i - 1][0])) jumped = true;
  }
  const after = await rows();
  await page.keyboard.press('z');
  await page.waitForTimeout(2500);
  const back = await rows();
  console.log(key, 'ticked', JSON.stringify(picked), 'rows', before.length, '->', after.length, '-> after z', back.length, 'frames 300-800ms still showing them', shownLate, 'of', looked, 'row below largest step', step);
  if (looked < 5) console.log(key + ': FAIL sampler saw too few frames');
  if (shownLate) console.log(`FAIL ${key}: the archived rows stayed on screen`);
  if (after.length !== before.length - 2 || picked.some((p) => after.includes(p))) console.log(key + ': FAIL the two rows should be gone');
  if (jumped) console.log(key + ': FAIL the row below jumped instead of gliding up');
  if (picked.some((p) => !back.includes(p))) console.log(key + ': FAIL Undo did not bring the rows back');
}
console.log('errors', errs);
await ctx.close();
