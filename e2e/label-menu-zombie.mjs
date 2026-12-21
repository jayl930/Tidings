// Gmail's "Label as" menu left on screen after l took a mail out of a bundle
// (Jay 2026-12-21, live on 1.0.361): Gmail brought its menu back with
// nothing holding it, so Escape, l and clicks outside all left it there.
// The late-menu watch kept sending Escape and l for 8s (arrows felt heavy),
// then the menu showed. It must never show, and must be closed for good.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); localStorage.setItem('fake-label-menu-zombie', '1'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); });
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
if (!p) console.log('FAIL l did not open the picker');
else {
  // Another bundle's label on, then this one's off: the mail moves (Jay's steps).
  const wi = p.findIndex(x => x.includes('Work'));
  for (let i = 0; i < wi; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const p2 = await pick();
  const ni = p2.findIndex(x => x.includes('Newsletters'));
  for (let i = 0; i < Math.abs(ni - wi); i++) await page.keyboard.press(ni < wi ? 'ArrowUp' : 'ArrowDown');
  await page.keyboard.press('Enter');
  await page.evaluate(() => {
    window.__m = []; const t0 = performance.now();
    const loop = () => { const on = [...document.querySelectorAll('body > div[role=menu]')].some(m => { const c = getComputedStyle(m); return m.getBoundingClientRect().height > 0 && c.opacity !== '0' && c.visibility !== 'hidden'; }); if (on) window.__m.push(Math.round(performance.now() - t0)); if (performance.now() - t0 < 10500) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3000);
  // Keys right after go to the list, not into Gmail's menu box.
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(7800);
  const m = await page.evaluate(() => window.__m);
  const clicks = await page.evaluate(() => window.__labelClicks ?? []);
  const sent = await page.evaluate(() => ({ zombie: !!document.getElementById('fake-zombie'), box: document.activeElement?.classList.contains('bqf') }));
  console.log('label clicks', JSON.stringify(clicks), '| menu on screen in', m.length, 'frames', m.length ? `${m[0]}..${m[m.length - 1]}ms` : '', '| zombie made', sent.zombie);
  if (!sent.zombie) console.log('FAIL the fake made no stray menu (test not exercised)');
  if (m.length) console.log('FAIL Gmail’s label menu showed after the picker closed');
  if (sent.box) console.log('FAIL focus was left in Gmail’s menu box');
  if (!clicks.includes('+Work') || !clicks.includes('-Newsletters')) console.log('FAIL the mail did not move');
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
