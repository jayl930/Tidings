// Turning bundles on and off: the panel's open and fold run in frames of
// their own. Gmail is sent to Home (on) or its inbox (off) only after them:
// started together, Gmail's navigation (100ms+ of work) froze the motion and
// the panel jumped, 16px to 173px on, 208px to 22px off (QA 2026-12-13).
// Here Gmail's navigation work is a 120ms busy loop on every hashchange.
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
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(1500);
await page.evaluate(() => addEventListener('hashchange', () => { const t = performance.now(); while (performance.now() - t < 120) { /* Gmail's navigation */ } }));
// Pre-paint sampler: slot width and hash every frame.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  let prev = t0;
  const ro = new ResizeObserver(() => {
    const s = document.querySelector('.gmail-bundles-slot');
    // Not yet in Gmail's row (appended to the page, 0px high): not on screen.
    const col = document.querySelector('.col');
    f.push({ t: Math.round(performance.now() - t0), w: s && s.parentElement !== document.body ? Math.round(s.getBoundingClientRect().width) : null, x: col ? Math.round(col.getBoundingClientRect().left) : null, hash: location.hash });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
  document.querySelector('.gbt-onoff').click();
}), ms);
// by: 'w' the panel's width (turning off folds it), 'x' Gmail's column (turning on slides it out from under the panel).
const check = (name, f, to, by = 'w') => {
  // The motion: frames from the first change to the last, ignoring frames with no panel on screen.
  const g = f.filter((x) => x.w !== null);
  const ws = g.map((x) => x[by]);
  const first = ws.findIndex((w) => w !== ws[0]);
  const last = ws.length - 1 - [...ws].reverse().findIndex((w) => w !== ws[ws.length - 1]);
  // A frame that took long while the panel moved: the motion stood still, then jumped.
  let stall = 0;
  for (let i = Math.max(first, 1); i <= last && i < g.length; i++) stall = Math.max(stall, g[i].t - g[i - 1].t);
  const navAt = f.find((x) => x.hash !== f[0].hash)?.t ?? null;
  const endAt = g[last]?.t ?? null;
  console.log(name, by === 'w' ? 'widths' : 'column at', ws.slice(Math.max(0, first - 1), last + 2).join(' '), 'frames', last - first + 1, 'longest frame', stall, 'nav at', navAt, 'motion ended', endAt);
  if (first < 0) console.log(`FAIL ${name}: the panel never moved`);
  if (stall > 50) console.log(`FAIL ${name}: the motion stood still for ${stall}ms`);
  if (last - first + 1 < 6) console.log(`FAIL ${name}: the motion took only ${last - first + 1} frames`);
  if (navAt !== null && endAt !== null && navAt < endAt) console.log(`FAIL ${name}: Gmail navigated during the motion`);
  const end = f[f.length - 1].w;
  if (to === 0 ? end !== null && end > 16 : Math.abs(end - to) > 2) console.log(`FAIL ${name}: ended at ${end}`);
};
const off = await sample(1200);
check('off', off, 0);
await page.waitForTimeout(800);
const on = await sample(1500);
check('on', on, off[0].w, 'x');
// Turned on, the panel stands at its full width from its first frame (Jay's pick A, 12-17): never a frame across the window or growing.
const ow = on.filter((x) => x.w !== null).map((x) => x.w);
if (ow.some((w) => w !== off[0].w)) console.log('FAIL on: the panel was not at its width from its first frame', [...new Set(ow)].join(' '));
// The column ends where it was before turning off.
if (on.at(-1).x !== off[0].x) console.log(`FAIL on: the column ended at ${on.at(-1).x}, was ${off[0].x}`);
await page.waitForTimeout(1500);
console.log('end hash', await page.evaluate(() => decodeURIComponent(location.hash)));
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
