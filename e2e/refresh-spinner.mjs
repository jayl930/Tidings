// Refresh's spinner: one element of ours over Gmail's refresh icon, turned by
// CSS transforms only (they run off the page's busy main thread; the old
// animated SVG background stuttered and restarted, QA 2026-12-13). It must sit
// on the icon for the whole refresh and go when it ends. Also: the toolbar
// copy must not keep the button's hover look (it was cut flat at the top).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#search/in%3Ainbox+label%3Awork');
await page.waitForTimeout(4000);
// Gmail marks the hovered button; a copy taken now must not keep it.
await page.evaluate(() => {
  const b = document.querySelector('div[act="20"]');
  b.classList.add('T-I-JW', 'T-I-JO');
  window.__spin = [];
  const tick = () => {
    const s = document.getElementById('gb-spin');
    if (s) {
      const r = s.getBoundingClientRect();
      const icon = [...document.querySelectorAll('div[act="20"] .asf')].find((e) => e.closest('#gb-snap-tb')) ?? document.querySelector('div[act="20"] .asf');
      const i = icon.getBoundingClientRect();
      const copy = document.querySelector('#gb-snap-tb div[act="20"]');
      const anims = s.getAnimations({ subtree: true }).map((a) => Object.keys(a.effect.getKeyframes()[0]).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join('+'));
      window.__spin.push({ dx: Math.round(r.left + r.width / 2 - (i.left + i.width / 2)), dy: Math.round(r.top + r.height / 2 - (i.top + i.height / 2)), shown: getComputedStyle(s).display !== 'none', hover: !!copy && /T-I-J[WO]/.test(copy.className), anims: [...new Set(anims)].join(',') });
    }
    if (!window.__done) requestAnimationFrame(tick);
  };
  tick();
});
await page.click('div[act="20"]');
await page.waitForFunction(() => document.body.classList.contains('gb-refreshing'), null, { timeout: 6000 }).catch(() => console.log('FAIL refresh never started'));
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(100);
const left = await page.evaluate(() => { window.__done = true; return !!document.getElementById('gb-spin'); });
const s = await page.evaluate(() => window.__spin);
// It follows the icon each frame, so a frame behind when the icon itself moves is fine; three in a row is not.
const isOff = (x) => x.shown && (Math.abs(x.dx) > 1 || Math.abs(x.dy) > 1);
const off = s.filter((x, i) => isOff(x) && isOff(s[i + 1] ?? {}) && isOff(s[i + 2] ?? {}));
console.log('frames with spinner', s.length, 'off the icon', s.filter(isOff).length, 'long', off.length, 'animated props', [...new Set(s.map((x) => x.anims))].join(' | '), 'hover copied', s.some((x) => x.hover));
if (!s.length) console.log('FAIL no spinner during refresh');
if (off.length) console.log('FAIL spinner off the icon', JSON.stringify(off[0]));
if (s.some((x) => x.anims.split(',').some((p) => p && p !== 'transform'))) console.log('FAIL spinner animates something other than transform');
if (s.some((x) => x.hover)) console.log('FAIL toolbar copy kept the hover look');
if (left) console.log('FAIL spinner left after refresh');
console.log('errors', JSON.stringify(errs));
await ctx.close();
