// Refresh while reading in the right split: the page read goes through the
// inbox pages, which closes the email, and back on the bundle it stayed
// closed (QA Q22, 2026-12-18), where Gmail's own refresh keeps it open. The
// email must stay on screen all along and be open again at the end.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-nav-closes', '1'); localStorage.setItem('fake-page-size', '4'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// Gmail's list toolbar, as read-top.mjs draws it: the open email's subject and chips then take our reading layout.
// Gmail's subject heading is inline-block (live 2026-12-19): its label chips sit beside it unless our layout puts them under it.
await page.addStyleTag({ content: 'h2.hP { display: inline-block; } body { background: #f8fafd; } div[role=main] { background: #fff; }' });
await page.evaluate(() => {
  window.__errs = [];
  addEventListener('error', (e) => window.__errs.push(e.message));
  // Gmail's toolbar: actions on the left, "Showing most recent" / pager / split toggle on the right (.Cr.aqJ).
  const t = document.createElement('div');
  t.className = 'G-atb';
  // The actions as Gmail draws them with an email open: 20px icons, 12px a side, groups 20px apart (536px).
  // Gmail's act ids (live 2026-12-16): Select | Archive, Spam, Delete | Unread, Snooze, Tasks | Move to, Labels (.mw), Automate | More (.nf).
  const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
  const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
  // As nested live: .aqK > .Cq > .bzn > .G-tF > groups; Gmail hides Refresh's group while an email is open.
  t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp([''])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
  t.setAttribute('gh', 'tm'); // Gmail's list toolbar
  document.querySelector('[role=main]').prepend(t);
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
await page.keyboard.press('o');
await page.waitForTimeout(1200);
const subject = await page.evaluate(() => document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null);
// Where the subject's label chips and the body stand: the still copy must show them in the same place.
const spots = (root) => { const h = root?.querySelector('h2.hP'); const c = h?.nextElementSibling, b = root?.querySelector('.a3s'); return h && c && b ? [c.getBoundingClientRect().left, c.getBoundingClientRect().top, b.getBoundingClientRect().top].map(Math.round).join(',') : null; };
const realSpots = await page.evaluate(`(${spots})(document.querySelector('div[role=main] .Nu.S3'))`);
await page.evaluate((f) => { window.__spots = new Function('root', `return (${f})(root)`); }, String(spots));
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__s = []; window.__arch = []; const t0 = performance.now(); let f = 0;
  const ro = new ResizeObserver(() => {
    const real = document.querySelector('div[role=main] .Nu.S3 h2.hP');
    const copy = document.getElementById('gb-pane-freeze');
    const realShown = !!real && real.getBoundingClientRect().width > 0;
    // The list's copy stays beside the email: none of it under the email's copy.
    const snap = document.getElementById('gb-snap');
    let over = 0;
    // (Gmail's rows fill the copy's width; the fake's don't: the copy's box itself.)
    if (snap && copy && snap.getBoundingClientRect().right > copy.getBoundingClientRect().left + 2) over = 1;
    if (copy && !window.__copySpots) { window.__copySpots = window.__spots(copy); window.__copyBg = getComputedStyle(copy).backgroundColor; }
    // The email's Archive button, over the email: on screen, where it was (QA Q77).
    const arch = [...document.querySelectorAll('.G-atb [act="7"]')].find((a) => {
      const b = a.getBoundingClientRect();
      if (!b.width || getComputedStyle(a).visibility === 'hidden') return false;
      const bar = a.closest('#gb-snap-tb');
      if (!bar || getComputedStyle(bar).overflow !== 'hidden') return true;
      const c = bar.getBoundingClientRect();
      return b.left >= c.left && b.right <= c.right;
    });
    window.__arch.push(arch ? Math.round(arch.getBoundingClientRect().left) : null);
    window.__s.push([Math.round(performance.now() - t0), realShown || !!copy, location.hash, over]);
  });
  ro.observe(probe);
  const loop = () => { f ^= 1; probe.style.width = 1 + f + 'px'; if (performance.now() - t0 < 7000) requestAnimationFrame(loop); else ro.disconnect(); };
  requestAnimationFrame(loop);
});
// The fake's refresh sits under the list once the reading layout lifts it: bring it to the top to click it.
const box = await page.evaluate(() => { const b = [...document.querySelectorAll('div[act="20"]')].find(e => e.offsetParent && !e.closest('.G-atb')); Object.assign(b.style, { position: 'relative', zIndex: '50' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.mouse.click(box.x, box.y);
await page.waitForTimeout(7500);
const s = await page.evaluate(() => window.__s);
const went = s.some(([, , h]) => /^#inbox/.test(h));
const gap = s.filter(([, shown]) => !shown).length;
const arch = await page.evaluate(() => window.__arch);
const archAt = await page.evaluate(() => Math.round([...document.querySelectorAll('.G-atb [act="7"]')].find((a) => a.getBoundingClientRect().width)?.getBoundingClientRect().left ?? -1));
const archOff = arch.filter((x) => x === null || Math.abs(x - archAt) > 1).length;
console.log('email Archive button at', archAt, 'frames it was gone or moved', archOff, 'of', arch.length);
if (archOff) console.log('FAIL the email\'s actions left their place during the refresh');
const copySpots = await page.evaluate(() => window.__copySpots);
// Gmail's pane is see-through over a white box on a grey page: the copy must be white too (QA Q78).
const copyBg = await page.evaluate(() => window.__copyBg);
console.log('still copy background', copyBg);
if (copyBg !== 'rgb(255, 255, 255)') console.log('FAIL the still copy is not on the white behind the email');
console.log('chips and body: email', realSpots, 'still copy', copySpots);
if (!realSpots || !copySpots) console.log('FAIL test setup: no subject chips or body to compare');
else if (realSpots !== copySpots) console.log('FAIL the still copy lays the email out differently (chips/body moved)');
const under = s.filter(([, , , over]) => over > 0).length;
console.log('frames with list rows under the email copy', under);
if (under) console.log('FAIL the list copy is drawn full width under the email');
const end = await page.evaluate(() => ({ subject: document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null, copy: !!document.getElementById('gb-pane-freeze'), hash: location.hash }));
console.log('reading', subject, 'read went to the inbox pages', went, 'frames without the email', gap, 'of', s.length, 'at the end', JSON.stringify(end));
if (!subject) console.log('FAIL no email opened to start with');
if (!went) console.log('FAIL the refresh did not read the inbox pages (test set-up)');
if (gap) console.log('FAIL the email left the screen during the refresh');
if (end.subject !== subject) console.log('FAIL the email read before is not open again after the refresh');
if (end.copy) console.log('FAIL the still copy of the email is left on screen');
console.log('errors', errs);
await ctx.close();
