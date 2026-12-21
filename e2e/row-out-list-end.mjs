// e on a row near the bottom of a list scrolled to its end: the list can't
// close up there. The rows below glided up a row, then the row went, the
// browser pulled the scroll back to the shorter list's end and every row in
// view snapped down a row in one frame: a glide, then a jump (QA Q135, live
// 2026-12-21). One motion instead: the rows above come down by what the
// scroll will lose, the rows below go up by the rest, and nothing moves after.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
for (const mode of ['one', 'ticked']) {
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { localStorage.setItem('fake-more-news', '30'); localStorage.setItem('fake-archive-delay', '850'); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  // Scrolled to the end; Gmail's cursor on the row above the last one.
  const setup = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    let s = rows[0].parentElement;
    while (s && !(/(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight)) s = s.parentElement;
    if (!s || s === document.body) return { n: rows.length, scroll: false };
    s.scrollTop = s.scrollHeight;
    rows.forEach((r) => r.classList.remove('btb'));
    rows[rows.length - 2].classList.add('btb');
    rows[rows.length - 2].tabIndex = -1;
    rows[rows.length - 2].focus({ preventScroll: true });
    return { n: rows.length, scroll: true, top: s.scrollTop, max: s.scrollHeight - s.clientHeight };
  });
  console.log(mode, 'setup', JSON.stringify(setup));
  if (!setup.scroll) { console.log(mode, 'FAIL the list does not scroll: no test'); await page.close(); continue; }
  await page.waitForTimeout(300);
  if (mode === 'ticked') {
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
      for (const r of rows.slice(-3, -1)) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true');
    });
    await page.waitForTimeout(300);
  }
  // Per frame: the row 3 above the first one going out, and the last row (below them).
  await page.evaluate(() => {
    window.__s = []; const t0 = performance.now();
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
    const last = rows.at(-1);
    let up = null;
    const loop = () => {
      if (!up) {
        const i = rows.findIndex((r) => r.hasAttribute('data-gb-out'));
        if (i >= 0) { up = rows[i - 3]; window.__s.push([0, up.__top0, last.__top0]); }
      }
      if (up) {
        if (!up.isConnected || !last.isConnected) return; // Gmail drew its list again: the motion is over
        window.__s.push([Math.round(performance.now() - t0), Math.round(up.getBoundingClientRect().top * 10) / 10, Math.round(last.getBoundingClientRect().top * 10) / 10]);
      }
      if (performance.now() - t0 < 800) requestAnimationFrame(loop);
    };
    for (const r of rows) r.__top0 = Math.round(r.getBoundingClientRect().top * 10) / 10;
    requestAnimationFrame(loop);
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(1100);
  const s = await page.evaluate(() => window.__s);
  console.log(mode, 'samples', JSON.stringify(s.filter((x, i) => i % 2 === 0).slice(0, 30)));
  if (!s.length) console.log(mode, 'FAIL no row went out');
  for (const [k, name] of [[1, 'the row above'], [2, 'the last row']]) {
    let jump = 0, ups = 0, downs = 0;
    for (let i = 1; i < s.length; i++) {
      const d = s[i][k] - s[i - 1][k];
      jump = Math.max(jump, Math.abs(d));
      if (d > 0.5) downs++;
      if (d < -0.5) ups++;
    }
    const travel = s.length ? Math.abs(s.at(-1)[k] - s[0][k]) : 0;
    console.log(mode, name, 'travel', travel, 'biggest frame step', jump);
    if (jump > 8 && jump > 0.6 * Math.max(travel, jump)) console.log(`${mode} FAIL ${name} jumped ${jump}px in one frame`);
    if (ups && downs) console.log(`${mode} FAIL ${name} went up and down (${ups} frames up, ${downs} down): two motions`);
  }
  console.log(mode, 'errors', JSON.stringify(errs));
  if (errs.length) console.log(mode, 'FAIL page errors');
  await page.close();
}
await ctx.close();
