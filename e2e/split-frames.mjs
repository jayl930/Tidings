// Right split: opening an email with → shows the pane, folds the panel to
// its rail and lets Gmail size its panes all in one frame; closing it with ←
// puts all of it back in the frame Gmail empties the pane. Live 2026-12-14:
// open took three frames (pane at old sizes, rail 90-140ms later, email
// re-wrapped after that), and close left a blank pane for ~210ms.
// Gmail's resize handler here is a 60ms busy loop, like its real work.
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
await page.evaluate(() => localStorage.setItem('fake-split', '1'));
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.evaluate(() => addEventListener('resize', () => { const t = performance.now(); while (performance.now() - t < 60) { /* Gmail sizing its panes */ } }));

// Pre-paint sampler: what each painted frame shows.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const slot = document.querySelector('.gmail-bundles-slot');
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const shown = !!pane && pane.getBoundingClientRect().width > 0;
    const h2 = !!pane?.querySelector('h2.hP');
    const sr = slot.getBoundingClientRect();
    // What shows at the panel's right end: the panel, or Gmail's list over it.
    const at = document.elementFromPoint(sr.right - 12, sr.top + 200);
    const s = { slot: Math.round(sr.width), top: at && slot.contains(at) ? 'panel' : 'gmail', pane: shown ? (h2 ? 'email' : 'blank') : 'none', sized: shown && pane.dataset.w === String(pane.offsetWidth), col: Math.round(slot.nextElementSibling.getBoundingClientRect().left), op: shown ? +(+getComputedStyle(pane).opacity).toFixed(2) : null };
    const p = f[f.length - 1];
    if (!p || p.slot !== s.slot || p.top !== s.top || p.pane !== s.pane || p.sized !== s.sized || p.col !== s.col || p.op !== s.op) f.push({ t: Math.round(performance.now() - t0), ...s });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

const row = page.locator('tr.zA.btb');
await row.focus();
const wide = await page.evaluate(() => Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().width));
const pOpen = sample(900);
await page.keyboard.press('ArrowRight');
const open = await pOpen;
console.log('open frames', JSON.stringify(open));
const last = open[open.length - 1];
if (last.pane !== 'email' || last.slot >= wide) console.log('FAIL the email did not open with the panel on its rail', JSON.stringify(last));
// Every frame is either the list alone (panel wide) or the email with the rail and Gmail's sizes.
const mixed = open.filter((s) => !(s.pane === 'none' && s.slot === wide) && !(s.pane === 'email' && s.slot < wide && s.sized));
if (mixed.length) console.log('FAIL open showed in-between frames', JSON.stringify(mixed));

// The column then glides to its place in frames of its own, one way only.
const glide = (frames, name) => {
  const cols = frames.map((x) => x.col);
  const end = cols[cols.length - 1];
  const steps = new Set(cols.slice(1, -1).filter((c) => c !== end)).size;
  const back = cols.slice(1).some((c, i) => Math.sign(c - cols[i]) && Math.sign(end - cols[0]) && Math.sign(c - cols[i]) !== Math.sign(end - cols[0]) && Math.abs(c - cols[i]) > 1);
  console.log(name, 'column x', cols.join(' '));
  // A frame that came late on a busy machine ate most of the 0.2s glide (168ms, CI 2026-12-22): nothing to judge then.
  const late = Math.max(...frames.slice(1).map((x, i) => (x.col !== frames[i].col ? x.t - frames[i].t : 0)));
  if (steps < 4 && late > 60) console.log(name, `not judged: a frame came ${late}ms after the last`);
  else if (steps < 4) console.log('FAIL', name, 'the list did not glide (', steps, 'steps)');
  if (back) console.log('FAIL', name, 'the list moved back and forth');
};
glide(open, 'open');
// The email fades in as the list glides (it was shown at once live, 2026-12-14: the pane had no width yet).
if (!open.some((x) => x.pane === 'email' && x.op !== null && x.op < 0.5)) console.log('FAIL the email did not fade in', JSON.stringify(open.map((x) => x.op)));
await page.waitForTimeout(600);
const focusIn = await page.evaluate(() => !!document.activeElement?.closest('.Nu.S3'));
console.log('focus in email', focusIn);
const pClose = sample(900);
await page.keyboard.press('ArrowLeft');
const close = await pClose;
console.log('close frames', JSON.stringify(close));
const end = close[close.length - 1];
if (end.pane !== 'none' || end.slot !== wide) console.log('FAIL the email did not close back to the wide panel', JSON.stringify(end));
const mixed2 = close.filter((s) => !(s.pane === 'none' && s.slot === wide) && !(s.pane === 'email' && s.slot < wide));
if (mixed2.length) console.log('FAIL close showed in-between frames (blank pane or half layout)', JSON.stringify(mixed2));
glide(close, 'close');
// The list slides out from under the panel, never over its rows (Jay 2026-12-16).
const over = close.filter((s) => s.slot === wide && s.top !== 'panel');
if (over.length) console.log('FAIL close: Gmail\'s list showed over the panel', JSON.stringify(over));
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
