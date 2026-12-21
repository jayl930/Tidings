// Right split, in a bundle, an email open: e archives it and Gmail shows the
// next one. For an email it has to fetch (live: an unread one) the pane sits
// empty ~0.3-0.7s first. Read as "the email was closed", the pane was hidden,
// the list went full width (one-line rows, half the height) and its scroll
// was cut to the shorter list, then the pane came back: the list jumped
// ~2000px and back, and the open email's row ended out of sight (QA Q134,
// live 2026-12-21). Gmail itself keeps the pane and the list as they are.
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
for (const fetch of [0, 600]) {
  await page.evaluate((fetch) => {
    localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-more-news', '4');
    if (fetch) localStorage.setItem('fake-split-fetch', String(fetch)); else localStorage.removeItem('fake-split-fetch');
  }, fetch);
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  const names = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); return rows.map(r => r.querySelector('[name]').getAttribute('name')); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  const want = names[3];
  await page.evaluate(() => {
    window.__f = []; const t0 = performance.now();
    const loop = () => {
      const list = [...document.querySelectorAll('div[role=main] .Nu.tf')].find(p => p.offsetParent);
      const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent);
      window.__f.push([Math.round(performance.now() - t0), list ? Math.round(list.getBoundingClientRect().width) : 0, pane ? Math.round(pane.getBoundingClientRect().width) : 0]);
      if (performance.now() - t0 < 1800) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(2200);
  const f = await page.evaluate(() => window.__f);
  const shown = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
  const w0 = f[0][1];
  const wide = f.filter(([, w, p]) => w > w0 + 20 || p < 50);
  console.log('fetch', fetch, 'list width', w0, '→ max', Math.max(...f.map(x => x[1])), '| pane gone frames', f.filter(([, , p]) => p < 50).length, '| shows', shown);
  if (wide.length) console.log(`FAIL fetch ${fetch}: the pane went away and the list went full width for ${wide.length} frames (from ${wide[0][0]}ms)`);
  if (shown !== want) console.log(`FAIL fetch ${fetch}: the pane shows ${shown}, not ${want}`);
}
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
