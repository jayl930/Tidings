// Right split: when an email opens the panel folds to its rail, and when it
// closes it comes back wide. In every painted frame only the open bundle may
// be coloured. Live 2026-12-16 (1.0.17x): on fold, every rail chip flashed its
// full label colour and faded out over 160ms (Preact reused the 8px colour
// square as the chip, and the chip's background transition ran from it); on
// unfold the open row's highlight faded in after the panel was already wide.
// Also: no CSS transition of the panel may run across the fold or unfold.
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

// Pre-paint sampler: per painted frame, which panel items show a colour
// (the mark in the rail, the row in the wide panel) and which transitions run.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const root = document.querySelector('gmail-bundles-panel').shadowRoot;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const clear = (c) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';
  const ro = new ResizeObserver(() => {
    const rail = !!root.querySelector('.panel.rail');
    const lit = [];
    for (const b of root.querySelectorAll('.bun')) {
      const el = rail ? b.querySelector('.mark') : b;
      if (!el) continue;
      const cs = getComputedStyle(el);
      const w = el.getBoundingClientRect().width;
      // Rail: grey lines are not a colour; wide: the 8px square is not a highlight.
      const grey = rail && el.classList.contains('dash');
      if (!clear(cs.backgroundColor) && !grey && w > (rail ? 6 : 12)) lit.push(`${b.dataset.key.slice(-6)}${b.classList.contains('on') ? '*' : ''}=${cs.backgroundColor}`);
    }
    const tr = root.getAnimations().filter((a) => a.transitionProperty).map((a) => `${a.effect.target.className}:${a.transitionProperty}`);
    const s = { rail, lit: lit.join(' | '), tr: tr.join(' ') };
    const p = f[f.length - 1];
    if (!p || p.rail !== s.rail || p.lit !== s.lit || p.tr !== s.tr) f.push({ t: Math.round(performance.now() - t0), ...s });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

const check = (frames, name, rail) => {
  console.log(name, 'frames', JSON.stringify(frames));
  const last = frames[frames.length - 1];
  if (last.rail !== rail) console.log('FAIL', name, 'panel did not end', rail ? 'on its rail' : 'wide');
  const after = frames.filter((x) => x.rail === rail);
  // Only the open bundle is ever coloured, and it shows its final colour from the first frame.
  for (const x of after) {
    const items = x.lit ? x.lit.split(' | ') : [];
    if (items.some((i) => !i.includes('*='))) console.log('FAIL', name, 'a bundle that is not open was coloured at', x.t, x.lit);
    if (x.lit !== last.lit) console.log('FAIL', name, 'the open bundle changed colour at', x.t, x.lit, '->', last.lit);
    if (x.tr) console.log('FAIL', name, 'a panel transition ran at', x.t, x.tr);
  }
  if (!last.lit.includes('*=')) console.log('FAIL', name, 'the open bundle is not highlighted', last.lit);
};

const row = page.locator('tr.zA.btb');
await row.focus();
const pOpen = sample(700);
await page.keyboard.press('ArrowRight');
check(await pOpen, 'open', true);
await page.waitForTimeout(500);
const pClose = sample(700);
await page.keyboard.press('ArrowLeft');
check(await pClose, 'close', false);

// The same with the pointer resting on the panel (hover styles across the fold).
await page.waitForTimeout(500);
await row.focus();
const pOpen2 = sample(700);
await page.keyboard.press('ArrowRight');
check(await pOpen2, 'open-again', true);

console.log('errors', JSON.stringify(errs));
await ctx.close();
