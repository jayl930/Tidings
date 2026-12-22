// Right split, an email open, marked unread (Shift+U, the toolbar's button or
// the envelope on its row): Gmail closes the email, and the pane stood blank
// ~260ms before the list went back to full width (live 2026-12-22, Q166). It
// goes in the frame the email goes now, as with u, Esc and the left arrow.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1400, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(3500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);

const run = async (how) => {
  await page.evaluate(() => [...document.querySelectorAll('#tb tr.zA')].find((r) => r.offsetParent).lastElementChild.click());
  await page.waitForTimeout(1800); // past the time a pick holds the pane
  const at = await page.evaluate((how) => {
    const row = [...document.querySelectorAll('#tb tr.zA')].find((r) => r.offsetParent);
    document.querySelectorAll('#tb tr.btb').forEach((r) => r.classList.remove('btb'));
    row.classList.add('btb');
    document.getElementById('t-unread')?.remove();
    let b = null;
    if (how !== 'Shift+U') {
      b = document.createElement(how === 'row' ? 'li' : 'div');
      b.id = 't-unread';
      if (how === 'row') b.className = 'bqX SHFPQe';
      else b.setAttribute('act', '2');
      b.style.cssText = 'position:fixed;left:700px;top:10px;width:24px;height:24px;z-index:9999;list-style:none;background:#888';
      (how === 'row' ? row.lastElementChild : document.body).append(b);
    }
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const T = (window.__T = { open: !!pane.querySelector('h2.hP'), blank: 0, gone: 0, closed: false });
    const L = () => {
      const now = performance.now(), email = pane.querySelector('h2.hP'), w = pane.getBoundingClientRect().width;
      if (!email) { T.gone ||= now; if (w > 0) T.blank = Math.round(now - T.gone) + 1; else T.closed = true; }
      if (!T.stop) requestAnimationFrame(L);
    };
    requestAnimationFrame(L);
    const r = b?.getBoundingClientRect();
    return r && [r.x + r.width / 2, r.y + r.height / 2];
  }, how);
  if (at) await page.mouse.click(...at);
  else await page.keyboard.press('Shift+U');
  await page.waitForTimeout(900);
  const t = await page.evaluate(() => { __T.stop = true; document.getElementById('t-unread')?.remove(); return __T; });
  console.log(how, JSON.stringify(t));
  if (!t.open || !t.gone) console.log(`FAIL ${how}: test did not reach the case`);
  // One frame is our read coming after Gmail's change; the grace is 150ms.
  if (t.blank > 60) console.log(`FAIL ${how}: the pane stood blank ${t.blank}ms`);
  if (!t.closed) console.log(`FAIL ${how}: the pane never closed`);
};
for (const how of ['Shift+U', 'toolbar', 'row']) await run(how);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
