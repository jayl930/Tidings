// With Korean input on, the l key types 'ㅣ' (e.key), not 'l': our label
// picker never opened, and on an open email Gmail's own label menu came up
// instead (Jay 2026-12-16, Dia 1.0.181). Gmail reads the key code; ours now
// reads the key too. Keys are sent the way the browser sends them with a
// Korean layout: key 'ㅣ' / 'ㄷ', code KeyL / KeyE, keyCode 76 / 69.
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
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu();const t=document.createElement('div');t.setAttribute('role','alert');t.textContent='Conversation '+(on?'removed from':'added to')+' "'+l+'".';document.body.append(t);setTimeout(()=>t.remove(),3000)});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input'))openMenu()});
</script>`;
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace('</body>', menu + '</body>');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
// Let the label fill Gmail's menu does in the background finish first.
await page.waitForTimeout(2500);
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
const cdp = await ctx.newCDPSession(page);
// A key as Chrome sends it with the Korean 2-set layout on.
const korean = async (text, code, keyCode) => {
  const base = { key: text, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text, unmodifiedText: text, ...base });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
};
await page.evaluate(() => { window.__k = []; document.addEventListener('keydown', (e) => e.isTrusted && window.__k.push(e.key), true); });
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? { items: [...r.querySelectorAll('.lp-i')].map((i) => i.textContent.trim()), focus: r.activeElement?.tagName ?? '' } : null;
});
await korean('ㅣ', 'KeyL', 76);
let p = null;
for (let i = 0; i < 40 && !(p && p.items.length); i++) { await page.waitForTimeout(25); p = await pick(); }
console.log('after ㅣ (l key):', JSON.stringify(p), 'keys seen', JSON.stringify(await page.evaluate(() => window.__k)));
if (!p) console.log('FAIL the l key in Korean input did not open the label picker');
else if (!p.items.length) console.log('FAIL the picker shows no labels');
const gmailMenuVisible = () => page.evaluate(() => { const m = document.querySelector('body>div.J-M'); return !!m && getComputedStyle(m).opacity !== '0'; });
if (await gmailMenuVisible()) console.log('FAIL Gmail\'s own menu showed');
await page.screenshot({ path: `${out}/labels-layout.png` });
// Korean typed in the picker's box stays Korean (a label search).
if (p) {
  await page.keyboard.insertText('ㅎ');
  const q = await page.evaluate(() => document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('input')?.value);
  console.log('typed in the box:', JSON.stringify(q));
  if (q !== 'ㅎ') console.log('FAIL Korean typed in the picker box changed:', q);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 40 && (await pick()); i++) await page.waitForTimeout(25);
  if (await pick()) console.log('FAIL Esc did not close the picker');
}
await page.waitForTimeout(2500);
if (await gmailMenuVisible()) console.log('FAIL Gmail\'s own menu left on screen after close');
// Gmail's page still gets the key as typed: only our own listeners read the Latin letter.
await page.evaluate(() => (window.__k = []));
await korean('ㅁ', 'KeyA', 65);
const k = await page.evaluate(() => window.__k);
console.log('ㅁ (a key) seen as', JSON.stringify(k));
if (k[0] !== 'ㅁ') console.log('FAIL Gmail should get the key as typed (ㅁ), got', k[0]);
// l with focus in the bundles panel (after a click there): our picker on
// Gmail's cursor row, not Gmail's own label menu (Jay 2026-12-16).
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(500);
const act = await page.evaluate(() => document.activeElement?.tagName);
console.log('focus after ← (panel):', act, await page.evaluate(() => [document.querySelectorAll('tr.zA.btb').length, [...document.querySelectorAll('tr.zA')].filter(r=>r.querySelector('[role=checkbox][aria-checked=true]')).length, !!document.querySelector('h2.hP')]));
await page.keyboard.press('l');
p = null;
for (let i = 0; i < 40 && !(p && p.items.length); i++) { await page.waitForTimeout(25); p = await pick(); }
console.log('l in the panel:', JSON.stringify(p));
if (act === 'GMAIL-BUNDLES-PANEL' && !p) console.log('FAIL l with focus in the panel did not open the label picker');
if (act !== 'GMAIL-BUNDLES-PANEL') console.log('FAIL test setup: focus should be in the panel, is', act);
if (await gmailMenuVisible()) console.log('FAIL Gmail\'s own menu showed (l from the panel)');
if (p) {
  await page.keyboard.press('Escape');
  for (let i = 0; i < 40 && (await pick()); i++) await page.waitForTimeout(25);
  const back = await page.evaluate(() => document.activeElement?.tagName);
  console.log('focus after Esc:', back);
  if (back !== 'GMAIL-BUNDLES-PANEL') console.log('FAIL after Esc the keyboard should be back in the panel, is on', back);
}
console.log('errors', JSON.stringify(errs));
await ctx.close();
