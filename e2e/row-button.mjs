// The Archive button Gmail shows on a row under the mouse. In a bundle Gmail
// kept the row on screen ~0.8s after the click and then it popped out (QA
// Q20, 2026-12-18), while e slides it out at once. The row must leave as on
// e, the rows below close up, and Undo bring it back.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-row-buttons', '1'); localStorage.setItem('fake-more-news', '3'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).display !== 'none').map(r => r.querySelector('[name]').getAttribute('name')));
const before = await rows();
const target = before[0], next = before[1];
const box = await page.evaluate(() => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.offsetParent); const b = r.querySelector('li.brq').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.evaluate(([t, n]) => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; const t0 = performance.now(); let f = 0;
  const find = (name) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === name);
  new ResizeObserver(() => {
    const r = find(t), m = find(n);
    const shown = !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5;
    window.__s.push([Math.round(performance.now() - t0), shown, m ? Math.round(m.getBoundingClientRect().top) : null]);
  }).observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 1600) requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}, [target, next]);
await page.mouse.click(box.x, box.y);
await page.waitForTimeout(1800);
const s = await page.evaluate(() => window.__s);
const shownLate = s.filter(([t, v]) => t > 300 && t < 750 && v).length;
const looked = s.filter(([t]) => t > 300 && t < 750).length;
// The row below: largest one-frame move while it rises into the gap.
let step = 0; for (let i = 1; i < s.length; i++) if (s[i][2] != null && s[i - 1][2] != null) step = Math.max(step, Math.abs(s[i][2] - s[i - 1][2]));
const after = await rows();
await page.keyboard.press('z');
await page.waitForTimeout(2500);
const back = await rows();
console.log('below', JSON.stringify(s.filter((x, i) => i && x[2] !== s[i - 1][2]).map(x => x[0] + ':' + x[2])));
console.log('clicked', target, 'rows', before.length, '->', after.length, '-> after z', back.length, 'frames 300-750ms still showing it', shownLate, 'of', looked, 'row below largest step', step);
if (looked < 5) console.log('FAIL sampler saw too few frames');
if (shownLate) console.log('FAIL the archived row stayed on screen after the click');
if (after.length !== before.length - 1 || after.includes(target)) console.log('FAIL the row should be gone');
if (step > 40) console.log('FAIL the row below jumped instead of gliding up');
if (!back.includes(target)) console.log('FAIL Undo did not bring the row back');
console.log('errors', errs);
await ctx.close();
