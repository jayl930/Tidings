// Home's skeleton (2026-12-13): Gmail's own row parts in grey
// where Gmail draws them (toolbar, each row's checkbox and star), soft bars
// only where text goes, section counts, nothing pulsing. Checks the parts sit
// at the x Gmail uses (measured on real Gmail), relative to the list's left edge.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
// Like Gmail on a fresh load: the first Home search answers late.
await page.addInitScript(() => {
  const add = window.addEventListener.bind(window);
  let first = true;
  window.addEventListener = (type, fn, opt) => {
    if (type !== 'hashchange') return add(type, fn, opt);
    return add(type, (e) => { if (first && location.hash.startsWith('#search')) { first = false; setTimeout(() => fn(e), 4000); } else fn(e); }, opt);
  };
});
const errs = []; page.on('pageerror', e => errs.push(String(e)));
// A first visit has no Home shape saved yet: load once so it is remembered.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(6000);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(300);
await page.reload();
await page.waitForFunction(() => document.getElementById('gb-skel'), null, { timeout: 8000 }).catch(() => {});
await page.waitForTimeout(400);
const s = await page.evaluate(() => {
  const sk = document.getElementById('gb-skel');
  if (!sk) return null;
  const L = sk.getBoundingClientRect().left, T = sk.getBoundingClientRect().top;
  const x = (e) => Math.round(e.getBoundingClientRect().left - L);
  const row = sk.querySelector('.s-row');
  const icons = row ? [...row.querySelectorAll('.s-i')].map(x) : [];
  const bars = row ? [...row.querySelectorAll('.s-bar')].map(x) : [];
  const tb = [...sk.children].filter((e) => e.classList.contains('s-i')).map((e) => [x(e), Math.round(e.getBoundingClientRect().top - T)]);
  const anim = [...sk.querySelectorAll('*')].some((e) => getComputedStyle(e).animationName !== 'none');
  const counts = [...sk.querySelectorAll('.s-name span')].map((e) => e.textContent);
  return { icons, bars, tb, anim, counts };
});
console.log('skeleton', JSON.stringify(s));
if (out) await page.screenshot({ path: `${out}/skeleton-shape.png` });
const fail = (m) => console.log('FAIL', m);
if (!s) fail('no skeleton on a fresh load');
else {
  if (JSON.stringify(s.icons) !== '[40,70]') fail('row checkbox and star should sit at x 40 and 70');
  if (s.bars[0] !== 114 || s.bars[1] !== 314) fail('sender and subject bars should start at x 114 and 314');
  if (JSON.stringify(s.tb) !== '[[24,62],[44,62],[84,62],[124,62]]') fail("toolbar icons should sit where Gmail's do");
  if (s.anim) fail('nothing should pulse');
  if (!s.counts.length || s.counts.some((c) => !/^\d+$/.test(c))) fail('each card shows its count');
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
