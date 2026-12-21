// Gmail can put a row into the list unseen and show it later with nothing
// changing in the list itself (live 2026-12-21, Q127: on Home, the first
// change after entering it: the starred mail was in the DOM 45s with no
// size, then showed). No read of ours ran then: the row popped in, the rows
// below jumped a row, and the next read seconds later ran the motion again
// from the old places. New rows come in and the rest glide, once.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
await page.addInitScript(() => localStorage.setItem('fake-more-news', '4'));
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => { data[0][2] = []; location.hash = '#inbox'; });
await page.waitForTimeout(1500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForFunction(() => location.hash.includes('search'));
await page.waitForTimeout(4500);
// Stratechery comes into the list unseen: a rule outside the list hides it.
await page.evaluate(() => {
  const st = document.createElement('style');
  st.id = 'hide-new';
  st.textContent = 'tr.zA:has([name="Stratechery"]) { display: none !important; }';
  document.head.append(st);
  data[0][2] = ['Newsletters'];
  route();
});
await page.waitForTimeout(4000);
// Samples TLDR's top and Stratechery's look every frame for 900ms after `act`.
const sample = (act) => page.evaluate((act) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const by = (n) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.offsetParent && x.querySelector('[name]')?.getAttribute('name') === n);
  const look = () => { const s = by('Stratechery'); f.push({ t: Math.round(performance.now() - t0), tldr: Math.round(by('TLDR').getBoundingClientRect().top), strat: s ? +getComputedStyle(s).opacity : null }); };
  const ro = new ResizeObserver(look);
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 900) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  look();
  setTimeout(() => {
    if (act === 'reveal') document.getElementById('hide-new').remove();
    // Any change in the list later on: Gmail marks a row, its cursor moves.
    else [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === 'TLDR').classList.add('zz-later');
  }, 0);
  requestAnimationFrame(loop);
}), act);
const steps = (f) => { let j = 0; for (let i = 1; i < f.length; i++) j = Math.max(j, Math.abs(f[i].tldr - f[i - 1].tldr)); return j; };
const shown = await sample('reveal');
const first = shown.find(x => x.strat !== null);
console.log('reveal: TLDR', shown[0].tldr, '->', shown[shown.length - 1].tldr, 'largest step', steps(shown), 'new row first opacity', first?.strat);
if (shown[0].tldr === shown[shown.length - 1].tldr) console.log('FAIL reveal: the list did not change (test set-up)');
if (steps(shown) > 20) console.log('FAIL reveal: a row jumped', steps(shown), 'px in one frame');
if (!first || first.strat > 0.5) console.log('FAIL reveal: the new mail popped in at full strength');
await page.waitForTimeout(1500);
const later = await sample('later');
const moved = Math.max(...later.map(x => Math.abs(x.tldr - later[0].tldr)));
const faded = later.some(x => x.strat !== null && x.strat < 0.99);
console.log('later read: TLDR moved', moved, 'px, new row faded again', faded);
if (moved > 1 || faded) console.log('FAIL the motion ran a second time on a later read');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
process.exit(0);
