// e pressed again just as the row before had faded: we had sent Gmail the j
// that moves its cursor on, but Gmail takes it a moment later (15-40ms). The
// key found no cursor row and sent a j of its own: the cursor went two rows
// down, that e was lost and the next e archived the row after (e e e on
// three rows archived the 1st and 3rd, live 2026-12-22, QA Q146). The key now
// waits for the cursor to land and archives the row it lands on.
// That row is still gliding up for the row before it: it must fade as the
// first one did, where it is. It vanished in one frame, and its glide's end
// put it a row up (live 2026-12-22, QA Q148).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
let failed = false;
const fail = (m) => { failed = true; console.log('FAIL ' + m); };
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-jk-frames', 'slow'); localStorage.setItem('fake-archive-delay', '700'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelector('div[role=main]:not(#gb-snap) tr.zA').focus());
await page.keyboard.press('j');
await page.waitForTimeout(300);
await page.evaluate(() => { const c = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb'); c.tabIndex = -1; c.focus({ preventScroll: true }); });
const want = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const id = (r) => +r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1] - 1000;
  const i = rows.findIndex((r) => r.classList.contains('btb'));
  // Our own j (not trusted) that moves Gmail's cursor on once a row has faded.
  window.__js = 0;
  window.addEventListener('keydown', (e) => { if (e.keyCode === 74 && !e.isTrusted) window.__js++; }, true);
  return rows.slice(i, i + 3).map(id);
});
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
  const i = rows.findIndex((r) => r.classList.contains('btb'));
  const three = rows.slice(i, i + 3);
  window.__pitch = three[1].getBoundingClientRect().top - three[0].getBoundingClientRect().top;
  window.__f = [];
  const t0 = performance.now();
  const loop = (ts) => {
    window.__f.push([Math.round(ts - t0), ...three.map((r) => (r.isConnected && r.offsetParent ? [+(+getComputedStyle(r).opacity).toFixed(2), Math.round(r.getBoundingClientRect().top)] : null))]);
    if (performance.now() - t0 < 2500) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
// Each next e right after our j went out, before Gmail took it (40ms here).
await page.keyboard.press('e');
for (let n = 1; n <= 2; n++) {
  await page.waitForFunction((n) => window.__js >= n, n, { timeout: 3000, polling: 2 }).catch(() => fail(`no cursor j after e ${n}`));
  await page.keyboard.press('e');
}
await page.waitForTimeout(3000);
const end = await page.evaluate(() => ({ rm: window.__rm || [], js: window.__js }));
console.log('want', JSON.stringify(want), 'archived', JSON.stringify(end.rm), 'our j', end.js);
if (JSON.stringify([...end.rm].sort((a, b) => a - b)) !== JSON.stringify([...want].sort((a, b) => a - b))) fail(`e e e archived ${JSON.stringify(end.rm)}, expected the three rows in turn ${JSON.stringify(want)}`);
const { f, pitch } = await page.evaluate(() => ({ f: window.__f, pitch: window.__pitch }));
for (let n = 1; n <= 3; n++) {
  const seen = f.map((x) => x[n] && [x[0], ...x[n]]).filter(Boolean);
  const mid = seen.filter(([, o]) => o > 0.02 && o < 0.98);
  const start = seen.findIndex(([, o]) => o < 0.98);
  // From the fade's start, while it still shows: never above where it glides to.
  const home = f[0][1][1];
  const up = start < 0 ? 0 : Math.max(0, ...seen.slice(start).filter(([, o]) => o > 0.02).map(([, , top]) => home - top));
  console.log(`row ${n}: ${mid.length} frames mid-fade, at most ${up}px above its place`);
  if (mid.length < 3) fail(`row ${n} vanished without its fade (${mid.length} frames in between)`);
  if (up > pitch * 0.4) fail(`row ${n} went ${up}px up while it faded`);
}
if (errs.length) fail('page errors ' + JSON.stringify(errs));
console.log(failed ? 'FAILED' : 'passed');
await ctx.close();
