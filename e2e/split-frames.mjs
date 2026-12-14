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
    const s = { slot: Math.round(slot.getBoundingClientRect().width), pane: shown ? (h2 ? 'email' : 'blank') : 'none', sized: shown && pane.dataset.w === String(pane.getBoundingClientRect().width) };
    const p = f[f.length - 1];
    if (!p || p.slot !== s.slot || p.pane !== s.pane || p.sized !== s.sized) f.push({ t: Math.round(performance.now() - t0), ...s });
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
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
