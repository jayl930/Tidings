// Right split, in a bundle, an email open: e, d, # and [ ] archive or delete
// it, and Gmail shows the next one at once but keeps the archived row in the
// list ~0.9s, then it pops out and the rows below jump (QA Q30, 2026-12-18).
// The row must leave at once, the way it does on e in the list, and the
// pane must show the email Gmail goes to ([ and e below, ] above). The same
// for Archive and Delete on the open email's own toolbar, and for a time
// picked from its Snooze menu (live 2026-12-18: no motion, the pane blank ~70ms).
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-more-news', '4'); });
for (const key of ['e', 'm', '!', ']', '[', 'd', 'toolbar archive', 'toolbar delete', 'toolbar snooze', 'b snooze', 'toolbar mute']) {
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  // The third row: rows above and below it.
  const names = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); return rows.map(r => r.querySelector('[name]').getAttribute('name')); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  const open = names[2], want = key === ']' ? names[1] : names[3];
  await page.evaluate((open) => {
    window.__f = []; const t0 = performance.now();
    const loop = () => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === open);
      const st = !row || !row.offsetParent ? 'x' : +getComputedStyle(row).opacity > 0.5 ? 'V' : 'f';
      // The reading pane's swap motion (the email leaves, the next one rises in), as on e.
      const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent);
      const moving = !!pane && document.getAnimations().some(a => a.effect?.target && pane.contains(a.effect.target));
      window.__f.push([Math.round(performance.now() - t0), st, moving]);
      if (performance.now() - t0 < 1400) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, open);
  if (key === 'b snooze') { await page.keyboard.press('b'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); }
  else if (key === 'toolbar mute') { await page.click('#fake-mtb-more'); await page.click('#fake-mtb-mute'); }
  else if (key === 'toolbar snooze') { await page.click('#fake-mtb-snooze'); await page.click('#fake-mtb-tomorrow'); }
  else if (key.startsWith('toolbar')) await page.click(`div[gh=mtb] [act="${key.endsWith('archive') ? 7 : 10}"]`);
  else await page.keyboard.press(key);
  await page.waitForTimeout(1700);
  const f = await page.evaluate(() => window.__f);
  const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
  const fullUntil = Math.max(0, ...f.filter(([, s]) => s === 'V').map(([t]) => t));
  const gone = f.find(([, s]) => s === 'x')?.[0];
  console.log(key, 'open', open, '→ shows', shown, '| row fully shown until', fullUntil, 'ms, gone at', gone, 'ms');
  if (fullUntil > 350) console.log(`FAIL ${key}: the archived row stayed in the list ${fullUntil}ms`);
  if (gone === undefined) console.log(`FAIL ${key}: the archived row never left`);
  if (shown !== want) console.log(`FAIL ${key}: the pane shows ${shown}, not ${want}`);
  if (!f.some(([, , m]) => m)) console.log(`FAIL ${key}: the reading pane swapped emails without its motion`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
