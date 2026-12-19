// Home's rows (starred mail, invites) are often older than the inbox's first
// page, and Home's copies weren't saved: after a reload on a bundle, the
// first visit to Home showed its header over an empty list ~0.4s (live, QA
// Q56 2026-12-18). Home's copies are saved too (Jay's pick A) and shown at once.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === name).click(), name);
const sampler = () => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const vis = (r) => { const b = r.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(r).visibility !== 'hidden'; };
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')].filter(vis);
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(vis);
    const tops = (rs) => Object.fromEntries(rs.map((r) => [r.querySelector('[name]')?.getAttribute('name'), Math.round(r.getBoundingClientRect().top)]));
    window.__frames.push({ t: Math.round(performance.now()), snap: snap.length, real: real.length, hash: location.hash, names: snap.map((r) => r.querySelector('[name]')?.getAttribute('name')).join('|'), snapTops: tops(snap), realTops: tops(real) });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
let fail = false;
const now = () => page.evaluate(() => performance.now());
const framesSince = (t) => page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);
const home = () => page.evaluate(() => [...document.querySelector("gmail-bundles-panel").shadowRoot.querySelectorAll(".bun")][0].click());

// A first load: Home is seen (its rows copied, saved a few seconds later), then a bundle.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await home();
await page.waitForTimeout(1500);
await click('Work');
await page.waitForTimeout(6500);
// Reload on the bundle's search: Home is never drawn before its first visit.
console.log('reload on', decodeURIComponent(await page.evaluate(() => location.hash)));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
await sampler();
const t = await now();
await home();
await page.waitForTimeout(1500);
const got = await framesSince(t);
const blank = got.filter((f) => !f.snap && !f.real);
console.log(`first visit to Home after the reload: ${got.length} frames, ${blank.length} blank, snapshot in ${got.filter((f) => f.snap).length}`, got.find((f) => f.snap)?.names ?? '');
if (blank.length > 1) { fail = true; console.log('FAIL Home: blank list on its first visit after a reload', JSON.stringify(blank.slice(0, 2))); }
// The copy is Home as Gmail's list then shows it: in its sections, each row
// where it will stand. After a reload Home's style was not in yet, and the
// copy came flat, in Gmail's order, then the rows jumped into their sections
// (live 2026-12-19, Q88).
const lastSnap = [...got].reverse().find((f) => f.snap && !f.real);
const firstReal = got.slice(got.indexOf(lastSnap)).find((f) => f.real && !f.snap);
const moved = lastSnap && firstReal ? Object.keys(lastSnap.snapTops).filter((n) => n in firstReal.realTops && Math.abs(lastSnap.snapTops[n] - firstReal.realTops[n]) > 1) : [];
console.log('copy rows', JSON.stringify(lastSnap?.snapTops), 'Gmail rows', JSON.stringify(firstReal?.realTops));
if (!lastSnap || !firstReal) { fail = true; console.log('FAIL test setup: no copy then Gmail rows'); }
if (moved.length) { fail = true; console.log('FAIL rows moved when Gmail\'s list came in:', moved.join(', ')); }
if (errs.length) { fail = true; console.log('FAIL page errors', errs); }
console.log(fail ? 'FAIL' : 'PASS');
await ctx.close();
process.exit(fail ? 1 : 0);
