// From a bundle to a Gmail list of its own (Sent, Spam, a search): Gmail keeps
// the bundle's rows on screen ~1s until it draws the new list. Those rows lost
// the bundle's header and look at once: the search box showed the bundle's raw
// search and the rows Gmail's search look (QA 2026-12-18, Q24). The bundle's
// rows keep its header and look until the new list is in; then Gmail's list
// shows as plain Gmail, with no header.
// A list Gmail draws at once (its Inbox through the Mail button, live
// 2026-12-18, Q26) is Gmail's from the first frame: the bundle's header stayed
// over it for 3s, held for rows that were no longer the bundle's.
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
// Gmail's list toolbar, where the bundle header sits; it stays with the old list while Gmail loads.
await page.evaluate(() => { const t = document.createElement('div'); t.className = 'G-atb'; t.style.height = '40px'; document.querySelector('[role=main]').prepend(t); });
await page.waitForTimeout(4500);

for (const [to, keep] of [['#sent', 600], ['#spam', 600], ['#search/hello', 600], ['#sent', 0]]) {
  await page.evaluate(() => { localStorage.removeItem('fake-route-keep'); [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click(); });
  await page.waitForTimeout(3000);
  const ids = await page.evaluate(() => [...document.querySelectorAll('div[role=main] #tb tr.zA')].map(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')).join());
  if (keep) await page.evaluate((k) => localStorage.setItem('fake-route-keep', String(k)), keep);
  // Per painted frame: o = the bundle's rows with its header and look, x = its rows without them, n = the new list, h = new list under a header.
  await page.evaluate((ids) => {
    window.__f = [];
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    let n = 0;
    const ro = new ResizeObserver(() => {
      const now = [...document.querySelectorAll('div[role=main] #tb tr.zA')].map(r => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')).join();
      const hdr = document.querySelector('.gmail-bundles-header-slot');
      const up = !!hdr && hdr.offsetHeight > 0;
      const look = document.body.classList.contains('gb-in-bundle') && document.body.classList.contains('gb-q-bundle');
      window.__f.push(now === ids ? (up && look ? 'o' : 'x') : (up ? 'h' : 'n'));
    });
    ro.observe(probe);
    const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (n < 90) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
    requestAnimationFrame(loop);
  }, ids);
  await page.evaluate((to) => { location.hash = to; }, to);
  await page.waitForTimeout(1800);
  const f = await page.evaluate(() => window.__f.join(''));
  console.log(`${to}${keep ? '' : ' (at once)'}: frames ${f.replace(/(.)\1+/g, (m, c) => c + m.length)}`);
  if (f.includes('x')) console.log(`FAIL ${to}: the bundle's rows showed without its header and look for ${(f.match(/x/g) ?? []).length} frames`);
  if (f.includes('h')) console.log(`FAIL ${to}: Gmail's new list showed under the bundle's header`);
  if (!f.endsWith('n')) console.log(`FAIL ${to}: did not end on Gmail's own list`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
