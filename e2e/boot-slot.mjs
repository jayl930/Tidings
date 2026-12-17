// First load (QA 2026-12-17): the panel went into Gmail's row ~0.3s after
// Gmail drew its column, which jumped 192px right, and the on/off button went
// into the top bar late, pushing the bar's buttons 48px. Now the boot script
// puts both in the frame Gmail draws their spots, with the width the panel
// had last time: from the first painted frame, nothing moves.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const fail = (m) => console.log('FAIL', m);
// Every painted frame from the start (a ResizeObserver runs after the frame's other callbacks, before paint).
await page.addInitScript(() => {
  const f = (window.__geo = []);
  const t0 = performance.now();
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  const ro = new ResizeObserver(() => {
    const col = document.querySelector('.col');
    const sup = document.querySelector('[aria-label="Support"]');
    f.push({
      t: Math.round(performance.now() - t0),
      col: col ? Math.round(col.getBoundingClientRect().left) : null,
      sup: sup ? Math.round(sup.getBoundingClientRect().left) : null,
      btn: !!document.querySelector('.gbt-onoff'),
      panel: !!document.querySelector('gmail-bundles-panel'),
    });
  });
  let n = 0;
  const loop = () => {
    if (!probe.isConnected && document.documentElement) { document.documentElement.append(probe); ro.observe(probe); }
    probe.style.width = (1 + (++n % 2)) + 'px';
    if (performance.now() - t0 < 4000) requestAnimationFrame(loop); else ro.disconnect();
  };
  requestAnimationFrame(loop);
});
// The first visit ever: nothing is known yet (the panel still comes in late).
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3500);
const stored = await page.evaluate(() => localStorage.getItem('gb-slot'));
console.log('stored', stored);
if (!stored) fail('the panel\'s place was not kept for the next load');
// The next load.
await page.reload();
await page.waitForTimeout(4200);
const geo = await page.evaluate(() => window.__geo);
const drawn = geo.filter((g) => g.col !== null);
const cols = [...new Set(drawn.map((g) => g.col))];
const sups = [...new Set(geo.filter((g) => g.sup !== null).map((g) => g.sup))];
console.log('frames', geo.length, 'column left', cols.join(' '), 'support left', sups.join(' '), 'panel from', geo.find((g) => g.panel)?.t);
if (!drawn.length) fail('no frame sampled');
if (cols.length !== 1) fail(`Gmail's column moved on load: ${cols.join(' -> ')}`);
if (sups.length !== 1) fail(`the top bar's buttons moved on load: ${sups.join(' -> ')}`);
// Gmail's top bar was never painted without the button (it pushed the bar's other buttons when it came).
const bare = geo.filter((g) => g.sup !== null && !g.btn).length;
if (bare) fail(`${bare} frames of the top bar without the on/off button`);
if (!geo.at(-1).panel) fail('no panel at the end');
// The panel is in the boot script's slot (one slot, in Gmail's row) and the button is one button.
const end = await page.evaluate(() => ({
  slots: document.querySelectorAll('.gmail-bundles-slot').length,
  inRow: document.querySelector('.gmail-bundles-slot')?.nextElementSibling?.classList.contains('col'),
  hasPanel: !!document.querySelector('.gmail-bundles-slot gmail-bundles-panel'),
  booted: document.querySelectorAll('[data-gb-boot]').length,
  buttons: document.querySelectorAll('.gbt-onoff').length,
  label: document.querySelector('.gbt-onoff')?.getAttribute('aria-label'),
}));
console.log('end', JSON.stringify(end));
if (end.slots !== 1 || !end.inRow || !end.hasPanel) fail('the panel is not in its slot');
if (end.booted) fail('a boot placeholder was left unadopted');
if (end.buttons !== 1) fail(`${end.buttons} on/off buttons`);
// Turned off, the next load keeps Gmail's own layout: no slot at all.
await page.evaluate(() => document.querySelector('.gbt-onoff').click());
await page.waitForTimeout(1200);
await page.reload();
await page.waitForTimeout(3000);
const off = await page.evaluate(() => ({ slots: document.querySelectorAll('.gmail-bundles-slot').length, col: Math.round(document.querySelector('.col').getBoundingClientRect().left), cols: [...new Set(window.__geo.filter((g) => g.col !== null).map((g) => g.col))], label: document.querySelector('.gbt-onoff')?.getAttribute('aria-label') }));
console.log('off', JSON.stringify(off));
if (off.slots) fail('a slot while bundles are off');
if (off.cols.length !== 1) fail(`Gmail's column moved on load with bundles off: ${off.cols.join(' -> ')}`);
if (off.label !== 'Turn on bundles') fail('the button does not say bundles are off');
await page.evaluate(() => document.querySelector('.gbt-onoff').click());
await page.waitForTimeout(800);
// Like Gmail: the main column (div.bkK) is drawn a few frames before the main area inside it exists.
// The slot must go in with the column, not with the main area (live, 1.0.201: 84 -> 276 at 1.26s).
const late = fixture
  .replace('<div class="col">', '<div class="col bkK">')
  .replace('<div role="main">', '<div data-late-main>')
  // The fake page's own script finds its main area by this mark, from the start.
  .replaceAll('[role=main]', '[data-late-main]')
  .replace('</body>', "<script>setTimeout(() => document.querySelector('[data-late-main]').setAttribute('role', 'main'), 600)</script></body>");
await ctx.unroute('https://mail.google.com/**');
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: late }));
await page.reload();
await page.waitForTimeout(3500);
const lg = await page.evaluate(() => window.__geo);
const lcols = [...new Set(lg.filter((g) => g.col !== null).map((g) => g.col))];
console.log('late main: column left', lcols.join(' '));
if (lcols.length !== 1) fail(`Gmail's column moved on load when its main area came late: ${lcols.join(' -> ')}`);
console.log('errors', errs);
if (errs.length) fail('page errors');
await ctx.close();
