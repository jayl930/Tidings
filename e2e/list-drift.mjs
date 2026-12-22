// Gmail runs a bundle's search again in the background now and then: new
// mail comes into the list, mail archived on another device leaves it. The
// new row popped in and the rows below jumped a row in one frame, with
// nothing done on the page (live 2026-12-21, Q126). New rows come in, the
// rest glide. Also in the right split with an email open beside the list.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
for (const split of [false, true]) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  await page.addInitScript((split) => { localStorage.setItem('fake-more-news', '4'); if (split) localStorage.setItem('fake-split', '1'); }, split);
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => { data[0][2] = []; location.hash = '#inbox'; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  // The motion waits for the user to keep still 3s (their own moves have motions
  // of their own). Under a busy runner the bundle's hash lands late: count the
  // 3s from there, not from the click.
  await page.waitForFunction(() => location.hash.includes('search'));
  await page.waitForTimeout(4500);
  if (split) {
    // An email open beside the list (a real click: the user then keeps still).
    await page.locator('tr.zA', { hasText: 'Digest 3' }).first().click();
    await page.waitForTimeout(4000);
    if (!(await page.evaluate(() => !!document.querySelector('.Nu.S3 h2.hP')))) console.log('FAIL split: no email open beside the list (test set-up)');
  }
  // Gmail's list changes by itself: `on` brings Stratechery in, else takes it out.
  const drift = (on) => page.evaluate((on) => new Promise((done) => {
    const f = [];
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    const t0 = performance.now();
    const ro = new ResizeObserver(() => {
      const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent);
      const by = (n) => rows.find(x => x.querySelector('[name]')?.getAttribute('name') === n);
      const s = by('Stratechery');
      f.push({ t: Math.round(performance.now() - t0), tldr: by('TLDR') ? Math.round(by('TLDR').getBoundingClientRect().top) : null, strat: s ? +getComputedStyle(s).opacity : null });
    });
    ro.observe(probe);
    let n = 0;
    const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 900) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
    // Gmail's list changes in a task of its own (a reply from its server), not in a frame callback.
    const tl = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(x => x.querySelector('[name]')?.getAttribute('name') === 'TLDR');
    f.push({ t: -1, tldr: Math.round(tl.getBoundingClientRect().top), strat: null });
    setTimeout(() => { data[0][2] = on ? ['Newsletters'] : []; route(); }, 0);
    requestAnimationFrame(loop);
  }), on);
  for (const on of [true, false]) {
    const f = await drift(on);
    const seen = f.filter(x => x.tldr !== null);
    const tops = seen.map(x => x.tldr);
    const total = tops.length ? Math.abs(tops[tops.length - 1] - tops[0]) : 0;
    let jump = 0;
    // A slow frame (CI under load) covers more of the 0.2s glide: there only
    // the whole way in one step is a jump.
    for (let i = 1; i < tops.length; i++) {
      const step = Math.abs(tops[i] - tops[i - 1]);
      const slow = i > 1 && seen[i].t - seen[i - 1].t > 40;
      if (!slow || step >= total - 1) jump = Math.max(jump, step);
    }
    const moved = tops.length ? Math.abs(tops[tops.length - 1] - tops[0]) : 0;
    const first = f.find(x => x.strat !== null);
    const name = (split ? 'split, ' : '') + (on ? 'new mail in' : 'mail gone');
    console.log(name, 'TLDR', tops[0], '->', tops[tops.length - 1], 'largest step', jump, on ? `new row first opacity ${first?.strat}` : '');
    if (!moved) console.log('FAIL', name, ': the list did not change (test set-up)');
    if (jump > 20) console.log('FAIL', name, ': a row jumped', jump, 'px in one frame');
    if (on && (!first || first.strat > 0.5)) console.log('FAIL', name, ': the new mail popped in at full strength');
    await page.waitForTimeout(4000);
  }
  console.log('errors', JSON.stringify(errs));
  await ctx.close();
}
process.exit(0);
