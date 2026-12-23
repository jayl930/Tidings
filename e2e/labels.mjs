// l on a mail row opens our label picker (Jay's pick B, 2026-12-14): no tick
// needed, type to find, Enter adds or takes off at once (Gmail's hidden menu
// does it), the picker stays open for the next one (Jay 2026-12-16), Esc
// closes it and leaves the list as it was.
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
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu();const t=document.createElement('div');t.setAttribute('role','alert');t.textContent='Conversation '+(on?'removed from':'added to')+' "'+l+'".';document.body.append(t);setTimeout(()=>t.remove(),3000);if(on)setTimeout(route,900)});m.append(it)}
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
const isOpen = async () => !!(await pick());
const openAgain = async (n) => {
  await page.evaluate((s) => { const r = [...document.querySelectorAll('tr.zA')].find(r => r.querySelector('.bog')?.textContent === s); if (r) { r.tabIndex = -1; r.focus(); } }, subj);
  await page.keyboard.press('l');
  let q = null;
  for (let i = 0; i < 40 && !(q && q.items.length); i++) { await page.waitForTimeout(25); q = await pick(); }
  if (!q) console.log('FAIL l did not open the picker', n);
  return q;
};
await page.keyboard.type('rec');
await page.waitForTimeout(150);
p = await pick();
console.log('after typing', JSON.stringify(p));
if (p?.hi !== 'Receipts') console.log('FAIL Receipts should be first for "rec"');
// Enter adds, and the picker stays for the next one (Jay 2026-12-16: add one,
// then take another off, without it closing). Esc goes back to the row.
const countOf = (name) => page.evaluate((name) => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent === name); return b ? +b.querySelector('.c').textContent : 0; }, name);
const rc0 = await countOf('Receipts');
await page.keyboard.press('Enter');
await page.waitForTimeout(700);
const applied = await page.evaluate(() => window.__applied ?? []);
p = await pick();
console.log('after Enter', JSON.stringify(p), 'applied', JSON.stringify(applied));
if (!applied.includes('+Receipts')) console.log('FAIL Receipts was not added in Gmail');
if (!p) console.log('FAIL the picker should stay open after a pick');
else {
  if (!p.items.some(x => x.startsWith('✓Receipts'))) console.log('FAIL Receipts should show as on after Enter');
  if (p.focus !== 'INPUT') console.log('FAIL focus should stay in the search box after a pick, is', p.focus);
}
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
const back1 = await page.evaluate(() => ({ focus: document.activeElement?.tagName, toast: [...document.querySelectorAll('[role=alert]')].some(a => getComputedStyle(a).visibility !== 'hidden'), bodyClass: document.body.classList.contains('gb-lp') }));
console.log('after Esc', JSON.stringify(back1));
if (await isOpen()) console.log('FAIL Esc should close the picker');
if (back1.focus !== 'TR') console.log('FAIL focus should be back on the row, is', back1.focus);
if (back1.bodyClass) console.log('FAIL page class left on after a pick');
// The panel follows at once: the conversation is in Receipts now.
const rc1 = await countOf('Receipts');
console.log('Receipts in the panel', rc0, '->', rc1);
if (rc1 !== rc0 + 1) console.log('FAIL the panel did not count the conversation in Receipts after the pick');
if (await gmailMenuVisible()) console.log('FAIL Gmail\'s own menu showed after a pick');
await page.screenshot({ path: `${out}/labels-added.png` });
p = await openAgain(2);
if (p && !p.items.some(x => x.startsWith('✓Receipts'))) console.log('FAIL Receipts should show as on when the picker opens again');
// Jay's QA 2026-12-14: after one change Gmail took focus (it redraws its list
// and focuses a row). Every key typed while the picker is open is the
// picker's, wherever focus went.
const panelFocus = () => page.evaluate(() => document.activeElement?.tagName.toLowerCase() === 'gmail-bundles-panel');
const tickedNow = () => page.evaluate(() => [...document.querySelectorAll('tr.zA [role=checkbox][aria-checked=true]')].length);
const ticked0 = await tickedNow();
const hash0 = await page.evaluate(() => location.hash);
const workOff0 = await page.evaluate(() => (window.__applied ?? []).filter(a => a === '-Work').length);
await page.evaluate(() => {
  const rs = document.querySelectorAll('tr.zA'); const r = rs[rs.length - 1]; r.tabIndex = -1;
  window.__steal = true;
  document.addEventListener('focusin', () => { if (window.__steal && document.activeElement !== r) r.focus(); }, true);
  r.focus();
});
await page.keyboard.press('x');
await page.keyboard.press('ArrowDown');
await page.evaluate(() => { window.__steal = false; });
await page.waitForTimeout(150);
p = await pick();
const q1 = await page.evaluate(() => document.querySelector('gmail-bundles-labels').shadowRoot.querySelector('input').value);
console.log('after Gmail took focus', JSON.stringify({ p, q1, ticked: await tickedNow(), hash: await page.evaluate(() => location.hash) }));
if (!p) console.log('FAIL the picker closed when Gmail took focus');
else if (p.focus !== 'INPUT') console.log('FAIL focus did not come back to the search box:', p.focus);
if (q1 !== 'x') console.log('FAIL a key typed while Gmail had focus should go into the search, got', JSON.stringify(q1));
if ((await tickedNow()) !== ticked0) console.log('FAIL x reached Gmail\'s list behind the picker');
if ((await page.evaluate(() => location.hash)) !== hash0) console.log('FAIL the list behind the picker moved');
await page.keyboard.press('Backspace');
await page.waitForTimeout(100);
if (!(await isOpen())) console.log('FAIL Backspace should only edit the text');
// ← with an empty box is "back": the picker closes with no change, and ← never reaches the panel.
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(400);
if (await isOpen()) console.log('FAIL ← with an empty box should close the picker');
if (await panelFocus()) console.log('FAIL ← reached the panel behind the picker');
// Esc closes too, also with text in the box.
await openAgain(3);
await page.keyboard.type('zz');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
if (await isOpen()) console.log('FAIL Esc should close the picker, also with text in it');
// Take Work off: it is this list's own label, so Gmail takes the conversation out of the list
// (~0.9s later, as live in a bundle).
p = await openAgain(4);
const wi = p ? p.items.findIndex(x => x.includes('Work')) : -1;
for (let i = 0; i < wi; i++) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
if (!(await isOpen())) console.log('FAIL the picker should stay open after taking Work off');
await page.keyboard.press('Escape');
await page.waitForTimeout(900);
const applied3 = await page.evaluate(() => window.__applied ?? []);
if (applied3.filter(a => a === '-Work').length !== workOff0 + 1) console.log('FAIL Work was not taken off', JSON.stringify(applied3));
const after = await page.evaluate(() => ({
  open: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'),
  gmailMenu: !!document.querySelector('body>div.J-M'),
  ticked: [...document.querySelectorAll('tr.zA [role=checkbox][aria-checked=true]')].length,
  bodyClass: document.body.classList.contains('gb-lp'),
  focus: document.activeElement?.tagName,
  archived: data.filter(d => d[5]).map(d => d[1]),
}));
console.log('after taking Work off', JSON.stringify(after));
if (after.open) console.log('FAIL the picker should close on Esc');
if (after.gmailMenu) console.log('FAIL Gmail\'s menu left open');
if (after.ticked) console.log('FAIL a row was left ticked');
if (after.bodyClass) console.log('FAIL page class left on');
if (after.archived.length) console.log('FAIL keys typed in the picker archived mail', after.archived);
// QA D40 / Jay 2026-12-15: Gmail's own menu came up after the picker had
// closed and stayed, with Escape doing nothing (focus not in it). Gmail
// opening it late is closed out of sight.
await openAgain(5);
await page.keyboard.press('Escape');
await page.evaluate(() => {
  window.__late = [];
  setTimeout(() => {
    const m = document.createElement('div'); m.setAttribute('role', 'menu'); m.className = 'J-M'; m.style.cssText = 'position:fixed;left:400px;top:100px;width:200px;height:200px;background:#fff;z-index:10';
    const inp = document.createElement('input'); inp.className = 'bqf'; m.append(inp);
    const it = document.createElement('div'); it.setAttribute('role', 'menuitemcheckbox'); it.title = 'Travel'; it.textContent = 'Travel'; m.append(it);
    inp.addEventListener('keydown', e => { if (e.key === 'Escape') m.remove(); });
    document.body.append(m);
    document.body.focus();
  }, 500);
  const t0 = performance.now();
  const tick = () => { const m = document.querySelector('body>div.J-M'); if (m && getComputedStyle(m).opacity !== '0') window.__late.push(Math.round(performance.now() - t0)); if (performance.now() - t0 < 1800) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await page.waitForTimeout(2000);
const late = await page.evaluate(() => ({ shown: window.__late.length, there: !!document.querySelector('body>div.J-M') }));
console.log('Gmail\'s menu coming up late', JSON.stringify(late));
if (late.shown) console.log('FAIL Gmail\'s menu showed after the picker closed', late.shown, 'frames');
if (late.there) console.log('FAIL Gmail\'s menu was left open after the picker closed');

// A click on the dim closes the picker and never reaches the mail behind it.
await page.evaluate(() => { const r = document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
await page.keyboard.press('l');
await page.waitForTimeout(400);
if (!(await pick())) console.log('FAIL l did not open the picker again');
const rowBox = await page.evaluate(() => { const rs = document.querySelectorAll('tr.zA'); const b = rs[rs.length - 1].getBoundingClientRect(); return { x: b.left + 30, y: b.top + b.height / 2 }; });
const hashA = await page.evaluate(() => location.hash);
const clicks = await page.evaluate(() => { window.__rowClicks = 0; document.querySelectorAll('tr.zA').forEach(r => r.addEventListener('click', (e) => { if (e.isTrusted) window.__rowClicks++; })); return 0; });
await page.mouse.click(rowBox.x, rowBox.y);
await page.waitForTimeout(600);
const afterDim = await page.evaluate(() => ({ open: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'), hash: location.hash, rowClicks: window.__rowClicks, ticked: [...document.querySelectorAll('tr.zA [role=checkbox][aria-checked=true]')].length }));
console.log('after a click on the dim', JSON.stringify(afterDim), clicks);
if (afterDim.open) console.log('FAIL a click on the dim did not close the picker');
if (afterDim.rowClicks || afterDim.hash !== hashA) console.log('FAIL the click went through to the mail behind the dim');
if (afterDim.ticked) console.log('FAIL a row was left ticked after the dim closed it');

// The conversation leaves the page while the picker is open (Gmail took it
// out of the list): the picker closes instead of floating with nothing to do.
await page.evaluate(() => { const r = document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
await page.keyboard.press('l');
await page.waitForTimeout(400);
if (!(await pick())) console.log('FAIL l did not open the picker a third time');
await page.evaluate(() => document.querySelector('tr.zA').remove());
await page.waitForTimeout(1000);
const afterGone = await page.evaluate(() => ({ open: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'), bodyClass: document.body.classList.contains('gb-lp') }));
console.log('after the conversation left', JSON.stringify(afterGone));
if (afterGone.open || afterGone.bodyClass) console.log('FAIL the picker stayed open after its conversation left the page');
// Keys work as before once it is closed: ← goes to the panel.
await page.evaluate(() => { const r = document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(200);
if (!(await panelFocus())) console.log('FAIL ← no longer reaches the panel after the picker closed');
console.log('errors', JSON.stringify(errs));
await ctx.close();
