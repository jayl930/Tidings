// l on a mail row opens our label picker (Jay's pick B, 2026-12-14): no tick
// needed, type to find, Enter adds or takes off at once (Gmail's hidden menu
// does it), the picker stays open, Esc closes it and leaves the list as it was.
// The fixture gets a Gmail-like label menu here (as verified live 2026-12-14:
// body > div.J-M, items [role=menuitemcheckbox][title][aria-checked], filter
// input.bqf; a click applies and closes the menu; l needs a ticked row).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], out = process.argv[4] ?? '/tmp';
const menu = `<script>
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('tr.zA [role=checkbox]');if(c)c.setAttribute('aria-checked',c.getAttribute('aria-checked')==='true'?'false':'true')},true);
const ALL=['Newsletters','Work','Receipts','3.Clients/1. Active/Acme','Travel'];
function closeMenu(){document.querySelectorAll('body>div.J-M').forEach(m=>m.remove())}
function openMenu(){closeMenu();const sel=[...document.querySelectorAll('tr.zA')].filter(r=>r.querySelector('[role=checkbox][aria-checked=true]'));if(!sel.length)return;
 const ids=sel.map(r=>+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000);
 const m=document.createElement('div');m.setAttribute('role','menu');m.className='J-M';m.style.cssText='position:fixed;left:400px;top:100px;background:#fff;border:1px solid #ccc;z-index:10';
 const inp=document.createElement('input');inp.className='bqf';m.append(inp);
 for(const l of ALL){const on=ids.every(i=>data[i][2].includes(l));const it=document.createElement('div');it.setAttribute('role','menuitemcheckbox');it.title=l;it.textContent=l;it.setAttribute('aria-checked',on?'true':'false');
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu();const t=document.createElement('div');t.setAttribute('role','alert');t.textContent='Conversation '+(on?'removed from':'added to')+' "'+l+'".';document.body.append(t);setTimeout(()=>t.remove(),3000)});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input'))openMenu()});
</script>`;
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace('</body>', menu + '</body>');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
const subj = await page.evaluate(() => document.querySelector('tr.zA.btb .bog')?.textContent);
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  const lp = r?.querySelector('.lp');
  return lp ? { items: [...r.querySelectorAll('.lp-i')].map(i => (i.classList.contains('on') ? '✓' : '') + i.textContent.trim()), secs: [...r.querySelectorAll('.lp-sec')].map(s => s.textContent), hi: r.querySelector('.lp-i.hi')?.textContent.trim(), focus: r.activeElement?.tagName ?? '', ctx: r.querySelector('.lp-ctx')?.textContent } : null;
});
const t0 = Date.now();
await page.keyboard.press('l');
let p = null;
for (let i = 0; i < 40 && !(p && p.items.length); i++) { await page.waitForTimeout(25); p = await pick(); }
console.log('open after', Date.now() - t0, 'ms', JSON.stringify(p));
if (!p) console.log('FAIL l did not open the picker');
else {
  if (!p.items.some(x => x.startsWith('✓Work'))) console.log('FAIL Work should show as on');
  if (p.focus !== 'INPUT') console.log('FAIL the search box should have focus, has', p.focus);
  if (!p.ctx || !p.ctx.includes(subj)) console.log('FAIL the picker should name the conversation');
}
const gmailMenuVisible = () => page.evaluate(() => { const m = document.querySelector('body>div.J-M'); return !!m && getComputedStyle(m).opacity !== '0'; });
if (await gmailMenuVisible()) console.log('FAIL Gmail\'s own menu showed');
await page.screenshot({ path: `${out}/labels-open.png` });
// Typing e or # in the box must never reach Gmail's list.
await page.keyboard.type('rec');
await page.waitForTimeout(150);
p = await pick();
console.log('after typing', JSON.stringify(p));
if (p?.hi !== 'Receipts') console.log('FAIL Receipts should be first for "rec"');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
p = await pick();
const applied = await page.evaluate(() => window.__applied ?? []);
console.log('after Enter', JSON.stringify(p), 'applied', JSON.stringify(applied));
if (!applied.includes('+Receipts')) console.log('FAIL Receipts was not added in Gmail');
if (!p) console.log('FAIL the picker closed after one change');
else if (!p.items.some(x => x.startsWith('✓Receipts'))) console.log('FAIL Receipts should show as on');
if (p && p.focus !== 'INPUT') console.log('FAIL focus left the search box after a change:', p.focus);
if (await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].some(a => getComputedStyle(a).visibility !== 'hidden'))) console.log('FAIL Gmail\'s toast showed under the picker');
await page.screenshot({ path: `${out}/labels-added.png` });
// Clear the search, take Work off with the arrows.
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
p = await pick();
if (!p) console.log('FAIL Esc with text should only clear the text');
const wi = p ? p.items.findIndex(x => x.includes('Work')) : -1;
for (let i = 0; i < wi; i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
const applied2 = await page.evaluate(() => window.__applied ?? []);
if (!applied2.includes('-Work')) console.log('FAIL Work was not taken off', JSON.stringify(applied2));
p = await pick();
const idx = p ? p.items.findIndex(x => x.includes('Work')) : -1;
if (idx !== wi) console.log('FAIL Work moved in the list after taking it off', wi, idx);
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
const after = await page.evaluate(() => ({
  open: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'),
  gmailMenu: !!document.querySelector('body>div.J-M'),
  ticked: [...document.querySelectorAll('tr.zA [role=checkbox][aria-checked=true]')].length,
  bodyClass: document.body.classList.contains('gb-lp'),
  focus: document.activeElement?.tagName,
  archived: data.filter(d => d[5]).map(d => d[1]),
}));
console.log('after Esc', JSON.stringify(after));
if (after.open) console.log('FAIL Esc did not close the picker');
if (after.gmailMenu) console.log('FAIL Gmail\'s menu left open');
if (after.ticked) console.log('FAIL a row was left ticked');
if (after.bodyClass) console.log('FAIL page class left on');
if (after.archived.length) console.log('FAIL keys typed in the picker archived mail', after.archived);
// Shift and other keys still do nothing odd: l with nothing under the cursor (empty list) leaves Gmail alone.
console.log('errors', JSON.stringify(errs));
await ctx.close();
