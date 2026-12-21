// A bundle's saved copy shows first; Gmail's list then has a mail the copy
// didn't (new since, or starred for Home). It popped in at the swap and the
// rows below jumped down a row in one frame (QA 2026-12-18, Q18). The rows
// already there must glide, not jump, and the new one come in.
// Also with a bundle far longer than the screen: only the rows on screen were
// counted as kept, against all the rows of the list, so a long bundle (Null,
// 50 rows) read as "another list" and the new mail popped in (live 2026-12-21, Q107).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
for (const more of [0, 80]) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  if (more) await page.addInitScript((n) => localStorage.setItem('fake-more-news', String(n)), more);
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const pick = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(n)).click(), name);
  // Stratechery is not in Newsletters yet when its copy is taken.
  await page.evaluate(() => { data[0][2] = []; location.hash = '#inbox'; });
  await page.waitForTimeout(1500);
  await pick('Newsletters');
  await page.waitForTimeout(2500);
  await pick('Work');
  await page.waitForTimeout(2500);
  // New mail for Newsletters arrives; Gmail's list takes a while to come.
  // It is now (labelled since, like a star for Home); Gmail's list takes a while to come.
  await page.evaluate(() => { data[0][2] = ['Newsletters']; localStorage.setItem('fake-route-delay', '500'); });
  const rec = page.evaluate(() => new Promise((done) => {
    const f = [];
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    document.documentElement.append(probe);
    const t0 = performance.now();
    const ro = new ResizeObserver(() => {
      const snap = document.getElementById('gb-snap');
      const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && getComputedStyle(r).visibility !== 'hidden');
      const at = (name) => { const r = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === name); return r ? Math.round(r.getBoundingClientRect().top) : null; };
      const brew = rows.find(x => x.querySelector('[name]')?.getAttribute('name') === 'Stratechery');
      f.push({ t: Math.round(performance.now() - t0), snap: !!snap, strat: at('TLDR'), brew: brew ? +getComputedStyle(brew).opacity : null });
    });
    ro.observe(probe);
    let n = 0;
    const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 1600) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
    requestAnimationFrame(loop);
  }));
  await pick('Newsletters');
  const f = await rec;
  await page.waitForTimeout(500);
  const tops = f.filter(x => x.strat !== null);
  let jump = 0;
  for (let i = 1; i < tops.length; i++) jump = Math.max(jump, Math.abs(tops[i].strat - tops[i - 1].strat));
  const firstBrew = f.find(x => x.brew !== null);
  const copyFrames = f.filter(x => x.snap).length;
  console.log(more ? `long bundle (+${more})` : 'short bundle', 'copy frames', copyFrames, 'TLDR tops', [...new Set(tops.map(x => x.strat))].join(','), 'largest step', jump, 'new row first opacity', firstBrew?.brew);
  if (!copyFrames) console.log('FAIL', more ? 'long:' : 'short:', 'the saved copy never showed (test set-up)');
  if (!firstBrew) console.log('FAIL', more ? 'long:' : 'short:', 'the new mail never showed');
  if (jump > 20) console.log('FAIL', more ? 'long:' : 'short:', 'a row jumped', jump, 'px in one frame when the new mail came in');
  if (firstBrew && firstBrew.brew > 0.5) console.log('FAIL', more ? 'long:' : 'short:', 'the new mail popped in at full strength');
  console.log('errors', JSON.stringify(errs));
  await ctx.close();
}
process.exit(0);
