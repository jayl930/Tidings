// No label: the l picker adds a label. Any label takes the conversation out of
// No label: Gmail kept the row ~0.7s under the open picker, then it popped out
// and the picker shut by itself (QA Q34, live 2026-12-18). The label goes on
// when the picker closes, and the row slides out at once, as on e.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-plain', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('No label')).click());
await page.waitForTimeout(3500);
const target = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); const r = rows[0]; r.classList.add('btb'); r.tabIndex = -1; r.focus(); return [r.querySelector('[name]').getAttribute('name'), rows.length]; });
console.log('No label rows', target[1], 'target', target[0]);
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) { console.log('FAIL l did not open the picker'); }
else {
  const label = p.find(x => !/No label/.test(x)) ?? p[0];
  const ni = p.indexOf(label);
  for (let i = 0; i < ni; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const shown = (t) => page.evaluate((t) => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t); return !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5; }, t);
  await page.waitForTimeout(1500);
  const stillOpen = !!(await pick());
  const stillShown = await shown(target[0]);
  console.log('1.5s after the pick: picker open', stillOpen, '| row shown', stillShown);
  if (!stillOpen) console.log('FAIL the picker shut by itself after one pick');
  if (!stillShown) console.log('FAIL the row popped out under the open picker');
  await page.evaluate((t) => {
    window.__s = []; const t0 = performance.now();
    const loop = () => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t); window.__s.push([Math.round(performance.now() - t0), !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5]); const n = document.getElementById('gb-arch-note')?.textContent; if (n) (window.__notes ??= []).push(n); if (performance.now() - t0 < 2500) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, target[0]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2700);
  const s = await page.evaluate(() => window.__s);
  const lastShown = Math.max(0, ...s.filter(([, v]) => v).map(([t]) => t));
  const clicks = await page.evaluate(() => window.__labelClicks ?? []);
  console.log('label', label, '| clicks', JSON.stringify(clicks), '| row shown until', lastShown, 'ms after Esc');
  if (!clicks.some(c => c.startsWith('+'))) console.log('FAIL the label was never added');
  // Nothing after it: a label just picked is not one Gmail's per-email No label search let in (no label fill).
  const after = clicks.slice(clicks.lastIndexOf('+' + label) + 1);
  if (clicks.lastIndexOf('+' + label) < 0 || after.length) console.log('FAIL Gmail\'s label menu was used again after the pick:', JSON.stringify(after));
  const toasts = await page.evaluate(() => (window.__toasts ?? []).filter(t => /ouldn/.test(t)));
  const ours = await page.evaluate(() => (window.__notes ?? []).find(n => /Couldn/.test(n)) ?? '');
  if (toasts.length || ours) console.log('FAIL a failure message showed:', JSON.stringify(toasts), ours);
  if (lastShown > 450) console.log(`FAIL the row stayed ${lastShown}ms after the picker closed`);
  if (s.length && s[s.length - 1][1]) console.log('FAIL the row is still in No label');
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
