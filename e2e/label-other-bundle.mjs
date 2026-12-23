// A mail with two labels: one taken off (or put on) in one bundle, then the
// other bundle. Its list comes from our copies until Gmail's search is in, and
// the row still had the old chip there, which then went (Jay 2026-12-23, kobiz
// off in kobiz, ↑ to IBK). Every frame must show the labels as they are now,
// right after Esc and a while later, and z puts the chip back.
// Leaving that other bundle within 10s of the change took the mail for archived:
// back there, or with the label put on again, it was missing from the copies.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
// One mail in both bundles; Gmail's search takes 1.2s.
const two = fixture.replace('function render(', "data.push(['Both','Two labels',['Newsletters','Work'],0]);\nfunction render(");
if (two === fixture) console.log('FAIL the test mail did not go in');
await page.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: two }));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-label-menu': '1', 'fake-label-out-ms': '900', 'fake-more-news': '3', 'fake-route-delay': '1200' })) localStorage.setItem(k, v); });
const bundle = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
const cursorOnIt = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
  const r = rows.find(x => x.querySelector('[name]').getAttribute('name') === 'Both');
  rows.forEach(x => x.classList.remove('btb')); r.classList.add('btb'); r.tabIndex = -1; r.focus();
});
/** The chips of the test mail in every frame, on the copy and on Gmail's row. */
const film = (ms) => page.evaluate((ms) => {
  window.__f = []; const t0 = performance.now();
  const loop = () => {
    const snap = document.getElementById('gb-snap');
    const r = [...(snap ?? document).querySelectorAll('tr.zA')].find(x => x.getBoundingClientRect().height > 0 && x.querySelector('[name]')?.getAttribute('name') === 'Both');
    if (r) window.__f.push([snap ? 'copy' : 'gmail', Math.round(performance.now() - t0), [...r.querySelectorAll('.at[title]')].map(c => c.title).sort().join('+')]);
    if (performance.now() - t0 < ms) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}, ms);
async function pickLabel(name) {
  await cursorOnIt();
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  await page.keyboard.type(name, { delay: 30 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
}
async function check(what, to, want) {
  await bundle(to);
  await film(2600);
  await page.waitForTimeout(2800);
  const f = await page.evaluate(() => window.__f);
  const on = f.filter(([w]) => w === 'copy');
  const bad = f.filter(([, , c]) => c !== want);
  console.log(what, 'copy frames', on.length, 'gmail frames', f.length - on.length, 'last', JSON.stringify(f.at(-1)));
  if (!on.length) console.log(`FAIL ${what}: the row was never on the copy`);
  if (bad.length) console.log(`FAIL ${what}: ${bad.length} frames with other chips than ${want}:`, JSON.stringify(bad[0]), JSON.stringify(bad.at(-1)));
}
for (const gap of [50, 1500]) {
  await page.goto(`https://mail.google.com/mail/u/0/?${gap}#inbox`);
  await page.waitForTimeout(4500);
  for (const b of ['Work', 'Newsletters']) { await bundle(b); await page.waitForTimeout(2500); }
  await pickLabel('Newsletters');
  await page.waitForTimeout(gap);
  // Only Work's own chip is left.
  await check(`off, ${gap}ms after Esc`, 'Work', 'Work');
  // On past it and back within 10s: still there.
  await bundle('Newsletters'); await page.waitForTimeout(300);
  await check(`back again, ${gap}ms`, 'Work', 'Work');
  if (gap < 1000) continue;
  await pickLabel('Newsletters');
  await page.waitForTimeout(1500);
  // Back in the bundle it had left, at once; and the other one shows the chip again.
  await check('put on again, its own bundle', 'Newsletters', 'Newsletters+Work');
  await check('put on again, the other', 'Work', 'Newsletters+Work');
  // z after a label taken off, then the other bundle.
  await bundle('Newsletters'); await page.waitForTimeout(2500);
  await pickLabel('Newsletters');
  await page.waitForTimeout(1300);
  await page.keyboard.press('z');
  await page.waitForTimeout(3000);
  await check('taken off, z', 'Work', 'Newsletters+Work');
}
console.log('clicks', JSON.stringify(await page.evaluate(() => window.__labelClicks)));
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
