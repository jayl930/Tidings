// Right split, in a bundle, an email open: Gmail's Labels button on the
// email's own toolbar, the bundle's label unticked, then Apply. Gmail keeps
// the email open and its row stayed in the list ~0.86s, then popped out and
// the rows below jumped (live 2026-12-18, Q44). The row must leave at once;
// the email stays open, as Gmail leaves it. A change that keeps the bundle's
// label keeps the row. A click on the label's NAME applies at once, no
// Apply, on the mouseup (live 2026-12-22, Q147): the row must leave at once then too.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-more-news', '4'); localStorage.setItem('fake-row-menu-more', '1'); localStorage.setItem('fake-archive-delay', '900'); });
for (const [what, untick, byName] of [['Label as, bundle label off', 'Newsletters'], ['Label as, kept', 'Work'], ['Label name, bundle label off', 'Newsletters', true], ['Label name, kept', 'Work', true]]) {
  await page.evaluate((on) => on ? localStorage.setItem('fake-label-name-apply', '1') : localStorage.removeItem('fake-label-name-apply'), !!byName);
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  const names = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); return rows.map(r => r.querySelector('[name]').getAttribute('name')); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  const open = names[2];
  await page.click('#fake-mtb-labels');
  await page.waitForTimeout(200);
  // Work is not on it: tick it on (a change that keeps Newsletters). Newsletters: tick it off.
  if (!byName) await page.click(`.fake-sub [role=menuitemcheckbox][title="${untick}"]`);
  await page.evaluate((open) => {
    window.__f = []; const t0 = performance.now();
    const loop = () => {
      const row = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === open);
      window.__f.push([Math.round(performance.now() - t0), !row || !row.offsetParent ? 'x' : +getComputedStyle(row).opacity > 0.5 ? 'V' : 'f']);
      if (performance.now() - t0 < 1500) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, open);
  if (byName) await page.click(`.fake-sub [role=menuitemcheckbox][title="${untick}"] .fake-name`);
  else await page.click('#fake-mtb-apply');
  await page.waitForTimeout(1700);
  const f = await page.evaluate(() => window.__f);
  const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
  const fullUntil = Math.max(0, ...f.filter(([, s]) => s === 'V').map(([t]) => t));
  const gone = f.find(([, s]) => s === 'x')?.[0];
  console.log(what, 'open', open, '→ shows', shown, '| row fully shown until', fullUntil, 'ms, gone at', gone);
  if (untick === 'Newsletters') {
    if (fullUntil > 350) console.log(`FAIL ${what}: the row stayed in the list ${fullUntil}ms`);
    if (gone === undefined) console.log(`FAIL ${what}: the row never left`);
  } else if (gone !== undefined) console.log(`FAIL ${what}: the row left though it keeps the bundle's label`);
  if (shown !== open) console.log(`FAIL ${what}: the pane shows ${shown}, not ${open}`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
