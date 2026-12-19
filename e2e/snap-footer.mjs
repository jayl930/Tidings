// z after e in a bundle: Gmail searches again and its list sits empty
// meanwhile, its page footer ("Program Policies", div.l2) halfway up the
// screen. The copy of the rows is up the whole time and has no background:
// the footer's text showed through the rows for ~2s (live 2026-12-19).
// Now: no frame shows Gmail's footer while the copy is up over an empty list,
// and the footer is back once Gmail's rows are.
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
await page.evaluate(() => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
// Gmail's page footer, under the list in the same box.
await page.evaluate(() => {
  const t = document.querySelector('div[role=main] table');
  const f = document.createElement('div');
  f.className = 'l2';
  f.textContent = 'Program Policies';
  f.style.cssText = 'height:40px';
  t.after(f);
});

const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const ft = document.querySelector('div[role=main]:not(#gb-snap) .l2');
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).length;
    f.push({ t: Math.round(performance.now() - t0), snap: !!document.getElementById('gb-snap'), rows, footer: !!ft && getComputedStyle(ft).visibility === 'visible' && ft.getBoundingClientRect().height > 0 });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const rec = sample(3000);
await page.keyboard.press('z');
const f = await rec;
await page.waitForTimeout(800);
const empty = f.filter(x => x.snap && x.rows === 0);
const through = empty.filter(x => x.footer);
const end = await page.evaluate(() => { const ft = document.querySelector('div[role=main]:not(#gb-snap) .l2'); return { snap: !!document.getElementById('gb-snap'), footer: !!ft && getComputedStyle(ft).visibility === 'visible' }; });
console.log(JSON.stringify({ frames: f.length, emptyUnderCopy: empty.length, footerThrough: through.length, end }));
if (!empty.length) console.log('FAIL: the copy was never up over an empty list (test did not reach the case)');
if (through.length) console.log(`FAIL: Gmail's footer showed under the copy in ${through.length} frames`);
if (end.snap || !end.footer) console.log('FAIL: footer not back once Gmail\'s list was');
if (errs.length) console.log('FAIL errors', errs);
await ctx.close();
