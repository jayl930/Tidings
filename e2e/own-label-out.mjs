// The label picker in a bundle: taking the bundle's own label off takes the
// conversation out of the list. Gmail kept the row ~0.9s, then it popped out
// and the rows below jumped (QA Q32, live 2026-12-18), on a row and on the
// open email alike. The row must leave at once, as on e.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-more-news', '3'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => i.textContent.trim()) : null;
});
for (const where of ['row', 'open email']) {
  if (where === 'open email') await page.evaluate(() => localStorage.setItem('fake-split', '1'));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  const target = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); return rows[1].querySelector('[name]').getAttribute('name'); });
  if (where === 'open email') {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1200);
    const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
    if (shown !== target) console.log('FAIL could not open', target, 'shows', shown);
  }
  await page.keyboard.press('l');
  let p = null;
  for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
  if (!p) { console.log('FAIL', where, 'l did not open the picker'); continue; }
  const ni = p.findIndex(x => x.includes('Newsletters'));
  for (let i = 0; i < ni; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.evaluate((t) => {
    window.__s = []; const t0 = performance.now();
    const loop = () => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === t); window.__s.push([Math.round(performance.now() - t0), !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5]); if (performance.now() - t0 < 2500) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, target);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2700);
  const s = await page.evaluate(() => window.__s);
  const lastShown = Math.max(0, ...s.filter(([, v]) => v).map(([t]) => t));
  const clicks = await page.evaluate(() => window.__labelClicks ?? []);
  console.log(where, target, '| label clicks', JSON.stringify(clicks), '| row shown until', lastShown, 'ms after Esc');
  if (!clicks.includes('-Newsletters')) console.log('FAIL', where, 'Newsletters was not taken off');
  if (lastShown > 450) console.log(`FAIL ${where}: the row stayed in the list ${lastShown}ms after the label went`);
  if (s.length && s[s.length - 1][1]) console.log('FAIL', where, 'the row is still in the list');
  // Gmail keeps the email open when its label goes (as the email's own Labels
  // menu, Q44); the next one must not open and be marked read (live Q53).
  if (where === 'open email') {
    const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
    console.log('pane shows', shown);
    if (shown !== target) console.log('FAIL open email: the pane moved to', shown, 'not', target);
  }
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
