// Enter pressed fast on one label in the picker: on, off, on (live
// 2026-12-18, Q54). Gmail's menu, opened again right after a change, still
// showed the label as it was before it: the 3rd Enter saw "on" and did
// nothing, so the picker showed the label on while Gmail had it off. What the
// picker shows at the end must be what Gmail has, for 2, 3 and 4 presses.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-menu-stale-ms', '400'); localStorage.setItem('fake-split', '1'); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].map(i => [i.textContent.trim(), !!i.querySelector('[aria-checked=true], .on, .lp-on') || i.getAttribute('aria-checked') === 'true' || i.getAttribute('aria-selected') === 'true' && false]) : null;
});
const label = 'Receipts';
for (const presses of [2, 3, 4]) {
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  const target = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].tabIndex = -1; rows[1].focus(); return rows[1].querySelector('[name]').getAttribute('name'); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  await page.keyboard.press('l');
  let p = null;
  for (let i = 0; i < 40 && !(p && p.length); i++) { await page.waitForTimeout(25); p = await pick(); }
  if (!p) { console.log('FAIL', presses, 'l did not open the picker'); continue; }
  await page.keyboard.type('rec');
  await page.waitForTimeout(300);
  for (let i = 0; i < presses; i++) await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  const shownOn = await page.evaluate((label) => {
    const r = document.querySelector('gmail-bundles-labels').shadowRoot;
    const i = [...r.querySelectorAll('.lp-i')].find(x => x.textContent.includes(label));
    return i ? i.outerHTML : null;
  }, label);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  const has = await page.evaluate(({ target, label }) => data.find(d => d[0] === target)[2].includes(label), { target, label });
  const clicks = await page.evaluate(() => window.__labelClicks ?? []);
  const want = presses % 2 === 1;
  console.log(presses, 'presses on', target, '| Gmail has', label, has, '| clicks', JSON.stringify(clicks));
  if (has !== want) console.log(`FAIL ${presses} presses: Gmail has ${label} ${has ? 'on' : 'off'}, the picker ended ${want ? 'on' : 'off'}`);
  if (!shownOn) console.log('FAIL picker row gone', presses);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
