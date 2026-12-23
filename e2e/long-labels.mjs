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
    const t = document.createElement('table');
    t.className = 'test-t'; t.style.cssText = 'width:100%;border-collapse:collapse';
    t.innerHTML = '<tr><td style="padding:0"><div class="test-icons"><span aria-label="Print all"></span><span aria-label="In new window"></span></div></td></tr>';
    const chips = conv.querySelector('.chips');
    chips.style.cssText = 'display:inline-block';
    chips.innerHTML = window.__labels.map((l) => `<div class="hN" data-name="${l}" style="display:inline-block;white-space:nowrap;line-height:20px;padding:0 6px;margin-right:4px;background:#ddd">${l}</div>`).join('');
    conv.replaceWith(t);
    t.querySelector('td').append(conv);
  };
  window.__labels = ['3.Projects/3. Production/First long customer', '3.Projects/3. Production/Second customer', 'Waiting for an answer'];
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
  return { over: pane.scrollWidth - pane.clientWidth, mainOver: main.scrollWidth - main.clientWidth, paneR: Math.round(pane.getBoundingClientRect().left + pane.clientWidth), more: right('.G-atb .T-I.nf'), archive: box(document.querySelector('.G-atb [act="7"]')), icon: right('.test-icons span:last-child'), chips: [...pane.querySelectorAll('.hN')].map(box) };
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
await page.evaluate(() => { document.querySelector('.Nu.S3 .hN').textContent = 'A label far longer than the pane is wide / '.repeat(5); dispatchEvent(new Event('resize')); });
await page.waitForTimeout(300);
check('a label wider than the pane', await look());
// An email wider than its pane by its own content: the actions stay in sight.
await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'width:1400px;height:10px'; document.querySelector('.Nu.S3 td').append(d); dispatchEvent(new Event('resize')); });
await page.waitForTimeout(300);
const w = await look();
console.log('wide email', JSON.stringify(w));
if (!(w.over > 0)) console.log('FAIL test setup: the email should be wider than its pane');
if (!(w.more <= w.paneR && w.more > w.paneR - 60)) console.log(`FAIL wide email: our last icon ends at ${w.more}, the pane at ${w.paneR}`);
console.log('errors', JSON.stringify(errs));
await ctx.close();
