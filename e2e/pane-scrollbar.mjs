// Right split: an email shorter than its pane has no scrollbar, and Gmail's
// icons above it (Print, New window) sit 16px further right. Our row of email
// actions ends after them and went past Gmail's column: a sideways scrollbar
// under the whole view. The scrollbar of a long email comes once its pictures
// are in: the actions stayed 16px off Gmail's icons (live 2026-12-22, Q154).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
// Scrollbars that take up room, as on Jay's Mac (headless hides them).
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', ignoreDefaultArgs: ['--hide-scrollbars'], args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => localStorage.setItem('fake-split', '1'));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.addStyleTag({ content: 'div[role=main] { overflow-x: auto; } .Nu.S3::-webkit-scrollbar { width: 16px; } .Nu.S3 { overflow: auto !important; } .Nu.S3 .a3s { height: 60px !important; min-height: 0 !important; overflow: hidden !important; } .test-icons { display: flex; justify-content: flex-end; height: 20px; margin-right: 10px; } .test-icons span { width: 20px; height: 20px; background: #333; }' });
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
  // Gmail's own icons at the top right of the email.
  const pane = document.querySelector('.Nu.S3');
  const put = () => { if (pane.querySelector('h2.hP') && !pane.querySelector('.test-icons')) { const d = document.createElement('div'); d.className = 'test-icons'; d.innerHTML = '<span aria-label="Print all"></span><span aria-label="In new window"></span>'; pane.prepend(d); } };
  new MutationObserver(put).observe(pane, { childList: true, subtree: true });
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3000);
await page.locator('#tb tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const look = () => page.evaluate(() => {
  const main = document.querySelector('div[role=main]'), pane = document.querySelector('.Nu.S3');
  const right = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().right) : null; };
  return { over: main.scrollWidth - main.clientWidth, bar: pane.offsetWidth - pane.clientWidth, more: right('.G-atb .T-I.nf'), icon: right('.test-icons span:last-child') };
});
const short = await look();
// The pictures load: longer than the pane, its scrollbar comes.
await page.evaluate(() => { const d = document.createElement('div'); d.id = 'test-tall'; d.style.height = '2000px'; document.querySelector('.Nu.S3').append(d); });
await page.waitForTimeout(500);
const long = await look();
await page.evaluate(() => document.getElementById('test-tall').remove());
await page.waitForTimeout(500);
const again = await look();
console.log('short', JSON.stringify(short), 'long', JSON.stringify(long), 'short again', JSON.stringify(again));
if (short.bar || !long.bar || again.bar) console.log('FAIL test setup: the pane should have a scrollbar only with the long email');
for (const [name, g] of [['short', short], ['long', long], ['short again', again]]) {
  if (g.over > 0) console.log(`FAIL ${name} email: the view is ${g.over}px too wide (sideways scrollbar)`);
  if (g.more === null || Math.abs(g.more - g.icon) > 1) console.log(`FAIL ${name} email: our last icon ends at ${g.more}, Gmail's at ${g.icon}`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
