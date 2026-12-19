// Right split, reading: e archives the open email, z brings it back. While
// the bundle searches again, the toolbar above the list is a copy. It was the
// copy saved from the full-width list: the email's actions (Archive, Spam,
// Delete, Unread...) sat in the list's column and the Select box moved 180px
// right, for the 2-3s of the search (QA Q81, live 2026-12-19). Now the copy is
// of the toolbar as it is on screen: every frame, the email's Archive button
// and the Select box stand where they stood before z.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.addStyleTag({ content: 'h2.hP { display: inline-block; } body { background: #f8fafd; } div[role=main] { background: #fff; }' });
// Gmail's list toolbar as refresh-reading.mjs draws it (act ids as live 2026-12-16).
await page.evaluate(() => {
  const t = document.createElement('div');
  t.className = 'G-atb';
  const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
  const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
  t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp(['sel'])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
  t.setAttribute('gh', 'tm');
  document.querySelector('[role=main]').prepend(t);
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
await page.keyboard.press('e');
await page.waitForTimeout(1500);

// Where a toolbar button is on screen: the first one shown (the copy's, while it is up).
const at = (act) => page.evaluate((act) => {
  const b = [...document.querySelectorAll(`.G-atb [act="${act}"]`)].find((a) => {
    const r = a.getBoundingClientRect();
    if (!r.width || getComputedStyle(a).visibility === 'hidden') return false;
    const bar = a.closest('#gb-snap-tb');
    if (!bar) return !document.getElementById('gb-snap-tb');
    const c = bar.getBoundingClientRect();
    return getComputedStyle(bar).overflow !== 'hidden' || (r.left >= c.left && r.right <= c.right);
  });
  return b ? Math.round(b.getBoundingClientRect().left) : null;
}, act);
const before = { arch: await at('7'), sel: await at('sel') };
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__f = []; const t0 = performance.now(); let n = 0;
  const pos = (act) => {
    const b = [...document.querySelectorAll(`.G-atb [act="${act}"]`)].find((a) => {
      const r = a.getBoundingClientRect();
      if (!r.width || getComputedStyle(a).visibility === 'hidden') return false;
      const bar = a.closest('#gb-snap-tb');
      if (!bar) return !document.getElementById('gb-snap-tb');
      const c = bar.getBoundingClientRect();
      return getComputedStyle(bar).overflow !== 'hidden' || (r.left >= c.left && r.right <= c.right);
    });
    return b ? Math.round(b.getBoundingClientRect().left) : null;
  };
  const ro = new ResizeObserver(() => { window.__f.push({ t: Math.round(performance.now() - t0), copy: !!document.getElementById('gb-snap-tb'), arch: pos('7'), sel: pos('sel') }); });
  ro.observe(probe);
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < 3500) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
  requestAnimationFrame(loop);
});
await page.keyboard.press('z');
await page.waitForTimeout(4000);
const f = await page.evaluate(() => window.__f);
const copied = f.filter((x) => x.copy);
const moved = f.filter((x) => x.arch !== before.arch || x.sel !== before.sel);
console.log(JSON.stringify({ before, frames: f.length, copied: copied.length, moved: moved.length, first: moved[0] }));
if (before.arch === null || before.sel === null) console.log('FAIL the email\'s toolbar was not on screen before z');
if (!copied.length) console.log('FAIL no toolbar copy while the bundle searched again (test did not reach the case)');
if (moved.length) console.log(`FAIL the toolbar changed in ${moved.length} frames (Archive ${moved[0].arch} vs ${before.arch}, Select ${moved[0].sel} vs ${before.sel})`);
if (errs.length) console.log('FAIL errors', errs);
await ctx.close();
