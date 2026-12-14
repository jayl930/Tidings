// A bundle switch is one change on screen: the rows, the header and the
// panel's highlight change in the same frame (QA 2026-12-14: live, the
// header came 1-2 frames after the new rows). With the arrow keys in the
// panel, the bundle's rows and header show at once with the highlight;
// they came ~225ms later, when Gmail was sent there, so each step felt like
// two ticks. Checked per frame, just before paint.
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
await page.waitForTimeout(2000);
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
// Visit each bundle once so each has a snapshot; Gmail's search takes a while, like live.
for (const n of ['Newsletters', 'Work', 'Receipts', 'Newsletters']) { await click(n); await page.waitForTimeout(3800); }
await page.evaluate(() => localStorage.setItem('fake-route-delay', '500'));

// Whose rows are on screen: the bundles each subject can be in (Roadmap is in Work and Acme).
const SENDERS = { Newsletters: ['AI chips', 'Browsers'], Work: ['Roadmap', '3 issues'], Receipts: ['Receipt'], Acme: ['Roadmap'] };
await page.evaluate((SENDERS) => {
  const owner = (names) => (names.length ? Object.keys(SENDERS).filter((b) => names.every((n) => SENDERS[b].includes(n))).join('/') || '?' : '-');
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')];
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && +getComputedStyle(r).opacity > 0.5);
    const rows = (snap.length ? snap : real).map((r) => r.querySelector('.bog')?.textContent);
    const header = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '';
    const lit = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on .name')?.textContent?.trim() ?? '';
    window.__frames.push({ t: Math.round(performance.now()), rows: owner(rows), header, lit });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}, SENDERS);

const framesSince = (t) => page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);
const now = () => page.evaluate(() => performance.now());
const show = (fs) => [...new Set(fs.map((f) => `${f.rows}|${f.header}|${f.lit}`))].join(' > ');
let fail = false;

// 1. A click: rows and header change together.
let t = await now();
await click('Work');
await page.waitForTimeout(1500);
let fs1 = await framesSince(t);
console.log('click Work:', show(fs1));
const has = (f, b) => f.rows.split('/').includes(b);
const split = fs1.filter((f) => has(f, 'Work') !== (f.header === 'Work'));
if (split.length) { fail = true; console.log('FAIL rows and header disagree for', split.length, 'frame(s) after the click', JSON.stringify(split.slice(0, 3))); }

// 2. Arrow keys in the panel: each step shows its bundle at once.
await page.keyboard.press('ArrowLeft'); // into the panel
await page.waitForTimeout(400);
const order = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun .name')].map((n) => n.textContent.trim()));
const next = order[order.indexOf('Work') + 1];
t = await now();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(1500);
const fs2 = await framesSince(t);
console.log('ArrowDown to', next, ':', show(fs2));
const lit = fs2.findIndex((f) => f.lit === next);
const both = fs2.findIndex((f) => has(f, next) && f.header === next);
console.log('highlight at frame', lit, ', rows + header at frame', both, `(${both >= 0 && lit >= 0 ? fs2[both].t - fs2[lit].t : '?'}ms later)`);
if (lit < 0 || both < 0 || both - lit > 1) { fail = true; console.log('FAIL the bundle\'s rows and header came after the highlight'); }
const split2 = both < 0 ? [] : fs2.slice(both).filter((f) => !has(f, next) || f.header !== next);
if (split2.length) { fail = true; console.log('FAIL rows or header left the bundle after showing it', JSON.stringify(split2.slice(0, 3))); }
const hash = await page.evaluate(() => decodeURIComponent(location.hash));
if (!hash.toLowerCase().includes(next.toLowerCase())) { fail = true; console.log('FAIL Gmail was not sent to the bundle', hash); }

// 3. Quick steps: only the last bundle is searched, and each step shows its own rows.
await page.evaluate(() => { window.__routes = []; });
t = await now();
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(60);
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(1800);
const fs3 = await framesSince(t);
const routes = await page.evaluate(() => window.__routes);
console.log('two quick ArrowUp:', show(fs3), '| searches', routes.length);
if (routes.length > 1) { fail = true; console.log('FAIL Gmail was sent every step'); }
const bad3 = fs3.filter((f) => f.rows !== '-' && !has(f, f.header));
if (bad3.length) { fail = true; console.log('FAIL rows of one bundle under another\'s header', JSON.stringify(bad3.slice(0, 3))); }

await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log(fail ? 'switch frames: problems above' : 'switch frames ok');
console.log('errors', JSON.stringify(errs));
await ctx.close();
