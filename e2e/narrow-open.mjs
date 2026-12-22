// Right split, narrow list (QA Q63, live 2026-12-19: small window or Gmail's
// Calendar side panel open): opening an email shows the pane, the list goes
// narrow and Gmail's rows wrap to more lines. The list kept its scroll, so
// the row clicked low in the list was pushed down out of sight. The row
// opened stays where it was, in the first frame and after; closing the
// email brings it back near where it was too.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-narrow-rows', '1'); localStorage.setItem('fake-more-news', '30'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === 'Newsletters').click());
await page.waitForTimeout(3000);

const NAME = 'Digest 9';
const rowOf = () => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find((r) => r.offsetParent && r.textContent.includes('Digest 9'));
const top = () => page.evaluate(({ NAME }) => {
  const r = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find((x) => x.offsetParent && x.textContent.includes(NAME));
  return r ? { top: Math.round(r.getBoundingClientRect().top), h: Math.round(r.getBoundingClientRect().height) } : null;
}, { NAME });
// Pre-paint frames: the row's top in every frame.
const sample = () => page.evaluate(({ NAME }) => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__tops = [];
  let flip = 0, on = 1;
  // Read after every other ResizeObserver of the frame (they run in order of depth): a 40-deep element is
  // resized from the first observer, so its own observer runs in a later round, just before paint.
  let deep = document.createElement('div');
  deep.style.cssText = 'width:1px;height:1px';
  const leaf = deep;
  for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.append(deep); deep = d; }
  deep.style.cssText = 'position:fixed;left:-30px;top:0;width:2px;height:2px;overflow:hidden';
  document.documentElement.append(deep);
  let flip2 = 0;
  const ro = new ResizeObserver(() => { leaf.style.width = `${1 + (flip2 ^= 1)}px`; });
  const ro2 = new ResizeObserver(() => {
    const r = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find((x) => x.offsetParent && x.textContent.includes(NAME));
    window.__tops.push(r ? Math.round(r.getBoundingClientRect().top) : null);
  });
  ro.observe(probe);
  ro2.observe(leaf);
  const tick = () => { if (!on) return; probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  window.__stopTops = () => { on = 0; ro.disconnect(); ro2.disconnect(); probe.remove(); deep.remove(); return window.__tops; };
}, { NAME });

let fail = false;
const before = await top();
console.log('before open', JSON.stringify(before));
if (!before || before.top > 700) { console.log('FAIL setup: the row is not on screen'); fail = true; }
await sample();
const tgt = await page.evaluateHandle(rowOf);
// Gmail moves its cursor to the row clicked (the fake opens the cursor row's email).
await page.evaluate((r) => { r.addEventListener('mousedown', () => { document.querySelectorAll('tr.zA.btb').forEach((x) => x.classList.remove('btb')); r.classList.add('btb'); }, { once: true }); }, tgt);
await tgt.click();
await page.waitForTimeout(1500);
const tops = await page.evaluate(() => window.__stopTops());
const open = await top();
const shown = await page.evaluate(() => !!document.querySelector('div[role=main] .Nu.S3 h2.hP'));
console.log('open', shown, JSON.stringify(open), 'frames', JSON.stringify([...new Set(tops)]));
if (!shown) { console.log('FAIL the email did not open'); fail = true; }
if (open && open.h <= before.h) console.log('note: the rows did not wrap (nothing to keep)');
if (!open || Math.abs(open.top - before.top) > 2) { console.log(`FAIL the opened row moved from ${before?.top} to ${open?.top}`); fail = true; }
const off = tops.filter((t) => t !== null && Math.abs(t - before.top) > 2);
if (off.length) { console.log('FAIL frames with the row elsewhere:', JSON.stringify(off)); fail = true; }

console.log('cursor', await page.evaluate(() => document.querySelector('div[role=main]:not([id]) tr.zA.btb')?.textContent.slice(0, 30)));
await page.keyboard.press('Escape');
await page.waitForTimeout(1500);
const closed = await top();
console.log('closed', JSON.stringify(closed));
if (!closed || Math.abs(closed.top - before.top) > 2) { console.log(`FAIL after close the row is at ${closed?.top}, was ${before.top}`); fail = true; }

// Opened and closed again: the rows get their new shape in the same frame as the list its new width, not
// ~60ms later when Gmail sets its class (live 2026-12-22, Q273).
const shapes = () => page.evaluate((NAME) => {
  window.__shapes = [];
  window.__shapesOn = true;
  const tick = () => {
    if (!window.__shapesOn) return;
    const r = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].find((x) => x.offsetParent && x.textContent.includes(NAME));
    const list = r?.closest('.ae4');
    const at = r && `${list.offsetWidth < 700 ? 'narrow' : 'wide'} ${r.offsetHeight}`;
    if (at && window.__shapes.at(-1) !== at) window.__shapes.push(at);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, NAME);
const seen = () => page.evaluate(() => { window.__shapesOn = false; return window.__shapes; });
for (const key of ['ArrowRight', 'Escape']) {
  await shapes();
  await page.keyboard.press(key);
  await page.waitForTimeout(1200);
  const got = await seen();
  console.log(key, JSON.stringify(got));
  if (got.length !== 2) { console.log(`FAIL ${key}: the rows changed shape after the list its width: ${got.join(' → ')}`); fail = true; }
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
process.exit(fail ? 1 : 0);
