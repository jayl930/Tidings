// Right split: an email with long nested labels. On one line together they are
// wider than the pane, and they made the whole email that wide: a sideways
// scroll, Gmail's icons and our row of actions past the right edge (Jay
// 2026-12-23). They wrap inside the pane instead.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
// Scrollbars that take up room, as on Jay's Mac (headless hides them).
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', ignoreDefaultArgs: ['--hide-scrollbars'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1500, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => localStorage.setItem('fake-split', '1'));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.addStyleTag({ content: 'div[role=main] { overflow-x: auto; } .Nu.S3::-webkit-scrollbar { width: 16px; } .Nu.S3 { overflow: auto !important; } .test-icons { display: flex; justify-content: flex-end; height: 20px; margin-right: 10px; } .test-icons span { width: 20px; height: 20px; background: #333; }' });
await page.evaluate(() => {
  // Gmail's toolbar: actions on the left, "Showing most recent" / pager / split toggle on the right (.Cr.aqJ).
  const t = document.createElement('div');
  t.className = 'G-atb';
  // The actions as Gmail draws them with an email open: 20px icons, 12px a side, groups 20px apart (536px).
  // Gmail's act ids (live 2026-12-16): Select | Archive, Spam, Delete | Unread, Snooze, Tasks | Move to, Labels (.mw), Automate | More (.nf).
  const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
  const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
  // As nested live: .aqK > .Cq > .bzn > .G-tF > groups; Gmail hides Refresh's group while an email is open.
  t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp([''])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
  document.querySelector('[role=main]').prepend(t);
  // The email as Gmail nests it: in a table, which grows with what is inside it. Its icons, then the subject and its chips.
  const pane = document.querySelector('.Nu.S3');
  const put = () => {
    const conv = pane.querySelector('.conv');
    if (!conv || pane.querySelector('.test-t')) return;
    // Live 2026-12-23: a flex row of .ha (subject, chips) and Gmail's icons; a chip is .ahR > .wYeeg > div > .hN and a second .wYeeg with its x.
    const t = document.createElement('div');
    t.className = 'test-t'; t.style.cssText = 'display:flex;padding:0 0 0 72px';
    const subj = document.createElement('div');
    subj.className = 'ha'; subj.style.flexGrow = window.__grow ? 1 : 0;
    const h2 = conv.querySelector('h2.hP'), chips = conv.querySelector('.chips');
    h2.style.cssText = 'display:inline;font-size:22px;line-height:28px';
    if (window.__subject) h2.textContent = window.__subject;
    chips.style.cssText = 'display:inline-flex;position:relative';
    chips.innerHTML = window.__labels.map((l) => `<div class="ahR" style="display:flex;margin-right:4px;background:#ddd;line-height:20px"><span class="wYeeg" style="white-space:nowrap"><div><div class="hN" style="display:inline-block;padding:0 6px;vertical-align:top">${l}</div></div></span><span class="wYeeg" style="white-space:nowrap"><div><div class="hO" style="display:inline-block;width:15px;overflow:hidden">x</div></div></span></div>`).join('');
    subj.append(h2, chips);
    const icons = document.createElement('div');
    icons.className = 'test-icons'; icons.style.cssText = 'margin-left:auto;flex:none;height:28px;width:174px';
    icons.innerHTML = '<span aria-label="Print all"></span><span aria-label="In new window"></span>';
    t.append(subj, icons);
    conv.classList.remove('ha');
    conv.prepend(t);
  };
  window.__labels = ['3.Projects/3. Production/First long customer', '3.Projects/3. Production/Second customer', 'Waiting for an answer'];
  window.__subject = 'Re: a subject that wraps over two lines '.repeat(2);
  new MutationObserver(put).observe(pane, { childList: true, subtree: true });
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3000);
await page.locator('#tb tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const look = () => page.evaluate(() => {
  const pane = document.querySelector('.Nu.S3'), main = document.querySelector('div[role=main]');
  const right = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().right) : null; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  return { over: pane.scrollWidth - pane.clientWidth, mainOver: main.scrollWidth - main.clientWidth, paneR: Math.round(pane.getBoundingClientRect().left + pane.clientWidth), more: right('.G-atb .T-I.nf'), archive: box(document.querySelector('.G-atb [act="7"]')), icon: right('.test-icons span:last-child'), chips: [...pane.querySelectorAll('.ahR')].map(box) };
});
const check = (name, g) => {
  console.log(name, JSON.stringify(g));
  if (g.over > 0) console.log(`FAIL ${name}: the email is ${g.over}px wider than its pane (sideways scroll)`);
  if (g.mainOver > 0) console.log(`FAIL ${name}: the view is ${g.mainOver}px too wide`);
  if (g.more === null || Math.abs(g.more - g.icon) > 1 || g.more > g.paneR) console.log(`FAIL ${name}: our last icon ends at ${g.more}, Gmail's at ${g.icon}, the pane at ${g.paneR}`);
  if (!g.chips.length || !g.chips.every((c) => c.r <= g.paneR)) console.log(`FAIL ${name}: a label ends past the pane (${g.paneR})`);
  if (!g.chips.every((c) => c.t >= g.archive.b || c.r <= g.archive.l)) console.log(`FAIL ${name}: a label lies under the actions`);
};
check('three long labels', await look());
// ↓ to the next email: laid out right from its first frame. Its labels stood one a line until our measure ~30ms later (live
// 2026-12-23). Gmail's actions can come a moment after the email: hidden for 60ms here.
const settled = page.evaluate(() => new Promise((done) => {
  const pane = document.querySelector('.Nu.S3'), old = pane.querySelector('h2.hP'), f = [], t0 = performance.now();
  const grps = [...document.querySelectorAll('.G-atb .G-tF > .G-Ni:not(:first-child)')].filter((g) => !g.querySelector('[act="20"]'));
  let shown = 0;
  new MutationObserver((_, m) => { if (pane.querySelector('h2.hP') !== old && pane.querySelector('.ahR')) { m.disconnect(); shown = performance.now(); grps.forEach((g) => { g.style.display = 'none'; }); setTimeout(() => grps.forEach((g) => { g.style.display = 'flex'; }), 60); } }).observe(pane, { childList: true, subtree: true });
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  // After layout, before the paint: what each frame shows.
  const ro = new ResizeObserver(() => {
    const h = pane.querySelector('h2.hP');
    if (!shown || !h || h === old) return;
    const o = h.getBoundingClientRect();
    f.push({ t: Math.round(performance.now() - shown), chips: [...pane.querySelectorAll('.ahR')].map((c) => { const r = c.getBoundingClientRect(); return `${Math.round(r.left - o.left)},${Math.round(r.top - o.top)}`; }).join(' ') });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = `${1 + (++n % 2)}px`; if (performance.now() - t0 < 1200) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}));
await page.keyboard.press('ArrowDown');
const steps = await settled;
const looks = steps.filter((x, i) => !i || x.chips !== steps[i - 1].chips);
console.log('next email, chips from its subject', JSON.stringify(looks));
if (steps.length < 5 || !steps[0].chips) console.log('FAIL test setup: the next email should show its labels');
if (looks.length !== 1) console.log('FAIL the next email: its labels moved after its first frame');
check('next email', await look());
// A short subject, the narrow part of Gmail's row: the chips still use the pane's whole width.
await page.evaluate(() => { document.querySelector('.Nu.S3 h2.hP').textContent = 'Hi'; dispatchEvent(new Event('resize')); });
await page.waitForTimeout(300);
const s1 = await look();
check('short subject', s1);
if (!(s1.chips[2]?.t === s1.chips[1]?.t)) console.log('FAIL short subject: the labels should fill the line, not stack one a line');
await page.evaluate(() => { document.querySelector('.Nu.S3 .hN').textContent = 'A label far longer than the pane is wide / '.repeat(5); dispatchEvent(new Event('resize')); });
await page.waitForTimeout(300);
check('a label wider than the pane', await look());
// An email wider than its pane by its own content: the actions stay in sight.
await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'width:1400px;height:10px'; document.querySelector('.Nu.S3 .conv').append(d); dispatchEvent(new Event('resize')); });
await page.waitForTimeout(300);
const w = await look();
console.log('wide email', JSON.stringify(w));
if (!(w.over > 0)) console.log('FAIL test setup: the email should be wider than its pane');
if (!(w.more <= w.paneR && w.more > w.paneR - 60)) console.log(`FAIL wide email: our last icon ends at ${w.more}, the pane at ${w.paneR}`);
// Gmail's Reply bar sticks to the pane's bottom (z-index auto); parts of the buttons in a message's header have z-index 1 (live 2026-12-23).
const over = await page.evaluate(() => {
  const pane = document.querySelector('.Nu.S3'), conv = pane.querySelector('.conv');
  const d = document.createElement('div');
  d.innerHTML = '<div style="height:20px"><button style="position:relative;width:40px;height:20px"><span id="test-hdr" style="position:absolute;inset:0;z-index:1;background:red"></span></button></div><div class="nH btDi4d" style="position:sticky;bottom:0;height:60px;background:#fff"></div>';
  conv.append(d);
  pane.scrollTop = 0;
  const bar = d.lastChild, hdr = d.querySelector('#test-hdr');
  hdr.scrollIntoView({ block: 'end' });
  const r = hdr.getBoundingClientRect(), b = bar.getBoundingClientRect();
  const e = document.elementFromPoint(r.left + 10, r.top + 10);
  return { behind: r.top >= b.top && r.bottom <= b.bottom, top: e === bar ? 'bar' : e?.id || e?.className };
});
console.log('reply bar', JSON.stringify(over));
if (!over.behind) console.log('FAIL test setup: the header button should be behind the Reply bar');
if (over.top !== 'bar') console.log(`FAIL a message's header button is drawn over the Reply bar (${over.top})`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
