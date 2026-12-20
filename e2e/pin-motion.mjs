// Pin and unpin a bundle while another is already pinned: the rows that make
// room must slide one way only and the line under the pinned bundles glide
// with them. The slide started from "the place of the row now at its old
// index", off by that line: moving rows first stepped 16px the wrong way and
// the line jumped 35px in one frame (QA Q21, 2026-12-18).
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
await page.waitForTimeout(3000);
const host = page.locator('gmail-bundles-panel');
const names = await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun:not(.home)')].filter(b => b.querySelector('.pin')).map(b => b.getAttribute('data-key')));
const pin = async (key) => {
  const r = host.locator(`.bun[data-key="${key}"]`);
  await r.hover(); await page.waitForTimeout(250);
  await r.locator('.pin').click();
};
await pin(names[1]); // one pinned already, as in Jay's panel
await page.mouse.move(700, 400); await page.waitForTimeout(1200);
const order = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun:not(.home)')].map(b => b.getAttribute('data-key')));
const record = (watch) => page.evaluate((w) => {
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; const t0 = performance.now(); let f = 0;
  const ro = new ResizeObserver(() => {
    const top = (el) => el ? Math.round(el.getBoundingClientRect().top * 10) / 10 : null;
    window.__s.push({ t: Math.round(performance.now() - t0), row: top(sr.querySelector(`.bun[data-key="${w}"]`)), seps: [...sr.querySelectorAll('.sep')].map(top) });
  });
  ro.observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 900) requestAnimationFrame(loop); else ro.disconnect(); };
  requestAnimationFrame(loop);
}, watch);
const verdict = async (what, dir) => {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => window.__s);
  let back = 0, sepStep = 0, rowStep = 0;
  for (let i = 1; i < s.length; i++) {
    const d = s[i].row - s[i - 1].row;
    rowStep = Math.max(rowStep, Math.abs(d));
    if (d * dir < -0.5) back = Math.max(back, Math.abs(d));
    if (s[i].seps.length === s[i - 1].seps.length) s[i].seps.forEach((y, j) => { sepStep = Math.max(sepStep, Math.abs(y - s[i - 1].seps[j])); });
  }
  const moved = Math.abs(s[s.length - 1].row - s[0].row);
  console.log(what, 'row moved', moved, 'largest step the wrong way', back, 'line largest step', sepStep, 'row largest step', rowStep, 'frames', s.length);
  if (s.length < 10) console.log('FAIL', what, 'sampler saw too few frames');
  if (moved < 10) console.log('FAIL', what, 'the watched row did not move');
  if (back > 1) console.log('FAIL', what, 'a row making room stepped the wrong way first');
  if (sepStep > 14) console.log('FAIL', what, 'the line under the pinned bundles jumped');
  if (rowStep > 14) console.log('FAIL', what, 'the watched row jumped instead of sliding');
};
// Pin the last bundle: the first unpinned row moves down to make room.
const before = await order();
const firstFree = before.find((k) => k !== names[1]);
const last = names[names.length - 1];
await record(firstFree);
await pin(last);
await verdict('pin', 1);
await page.mouse.move(700, 400); await page.waitForTimeout(800);
// Unpin it again: that row moves back up.
await record(firstFree);
await pin(last);
await verdict('unpin', -1);
await page.mouse.move(700, 400); await page.waitForTimeout(800);
// Pin the first bundle under the pinned ones: the order stays, only the line
// moves below it. The row and the line snapped 16px (live 2026-12-20, Q105).
await record(firstFree);
await pin(firstFree);
await verdict('pin in place', -1);
await page.mouse.move(700, 400); await page.waitForTimeout(800);
await record(firstFree);
await pin(firstFree);
await verdict('unpin in place', 1);
console.log('errors', errs);
await ctx.close();
