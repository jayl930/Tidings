// Gmail's right-click menu on a row in a bundle, then Move to (any label)
// or Label as with the bundle's own label unticked and Apply: the row leaves
// the bundle, but Gmail kept it on screen ~0.8s and then it popped out and
// the rows below jumped (live 2026-12-18, Q39). It slides out at once and
// the rest close up, as on Archive (Q27).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-archive-delay', '850'); localStorage.setItem('fake-row-menu', '1'); localStorage.setItem('fake-row-menu-more', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const rows = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).display !== 'none').map(r => r.querySelector('[name]').getAttribute('name')));
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const center = (sel, text) => page.evaluate(([sel, text]) => { const e = [...document.querySelectorAll(sel)].find(x => !text || x.textContent.trim() === text || x.title === text); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + Math.min(10, b.width / 2), y: b.top + b.height / 2 }; }, [sel, text]);
for (const what of ['Move to', 'Move to a tab', 'Label as', 'Label as, kept']) {
  const before = await rows();
  const picked = before[1], below = before[2];
  const box = await page.evaluate((name) => {
    const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === name);
    const b = r.querySelector('[name]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, picked);
  await page.mouse.click(box.x, box.y, { button: 'right' });
  await page.waitForTimeout(300);
  const sub = await center('#fake-row-menu [role=menuitem]', what.startsWith('Label') ? 'Label as' : 'Move to');
  await page.mouse.click(sub.x, sub.y);
  await page.waitForTimeout(200);
  if (what === 'Label as') {
    const nl = await center('.fake-sub [role=menuitemcheckbox]', 'Newsletters');
    await page.mouse.click(nl.x, nl.y);
    await page.waitForTimeout(150);
  }
  if (what === 'Label as, kept') {
    const w = await center('.fake-sub [role=menuitemcheckbox]', 'Work');
    await page.mouse.click(w.x, w.y);
    await page.waitForTimeout(150);
  }
  await page.evaluate(([p, n]) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    window.__s = []; const t0 = performance.now(); let f = 0;
    const find = (name) => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.querySelector('[name]')?.getAttribute('name') === name);
    const shown = (r) => !!r && !!r.offsetParent && getComputedStyle(r).display !== 'none' && +getComputedStyle(r).opacity > 0.5;
    new ResizeObserver(() => {
      const m = find(n);
      window.__s.push([Math.round(performance.now() - t0), shown(find(p)), m ? Math.round(m.getBoundingClientRect().top) : null]);
    }).observe(probe);
    const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 1700) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, [picked, below]);
  const go = what.startsWith('Move to') ? await center('.fake-sub [role=menuitem][title]', what === 'Move to' ? 'Receipts' : 'Promotions') : await center('.fake-sub .J-JK:not([act])');
  await page.mouse.click(go.x, go.y);
  await page.waitForTimeout(1900);
  const s = await page.evaluate(() => window.__s);
  const shownLate = s.filter(([t, v]) => t > 300 && t < 800 && v).length;
  const looked = s.filter(([t]) => t > 300 && t < 800).length;
  let step = 0; for (let i = 1; i < s.length; i++) if (s[i][2] != null && s[i - 1][2] != null) step = Math.max(step, Math.abs(s[i][2] - s[i - 1][2]));
  const after = await rows();
  console.log(what, JSON.stringify(picked), 'rows', before.length, '->', after.length, 'frames 300-800ms still showing it', shownLate, 'of', looked, 'row below largest step', step);
  if (looked < 5) console.log(`FAIL ${what}: sampler saw too few frames`);
  if (what === 'Label as, kept' || what === 'Move to a tab') {
    // Another label changed, the bundle's own kept (or only its inbox tab): the row stays.
    if (!after.includes(picked) || shownLate < looked) console.log(`FAIL ${what}: the row should stay (its bundle label is still on)`);
    await page.evaluate(() => document.querySelectorAll('tr.zA [role=checkbox]').forEach(c => c.setAttribute('aria-checked', 'false')));
    continue;
  }
  if (shownLate) console.log(`FAIL ${what}: the row stayed on screen after ${what}`);
  if (after.length !== before.length - 1 || after.includes(picked)) console.log(`FAIL ${what}: the row should be gone`);
  if (step > 40) console.log(`FAIL ${what}: the row below jumped instead of gliding up`);
}
console.log('errors', errs);
if (errs.length) console.log('FAIL page errors');
await ctx.close();
