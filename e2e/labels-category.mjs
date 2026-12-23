// Gmail's label menu lists the inbox categories (Social, Promotions...) with
// the labels. A conversation is in exactly one: ticking Social moves it there
// and Promotions goes; a click on its own category does nothing in Gmail.
// The picker showed Promotions still ticked after the move, and Social taken
// off on a second click while Gmail kept it (live 2026-12-18, Q51).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
// Gmail's label menu, as in labels-repeat.mjs, plus the categories: one per conversation (window.__cat).
const menu = `<script>
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('tr.zA [role=checkbox]');if(c)c.setAttribute('aria-checked',c.getAttribute('aria-checked')==='true'?'false':'true')},true);
const ALL=['Social','Promotions','Updates','Forums','Newsletters','Work','Receipts','Travel'];const CATS=['Social','Promotions','Updates','Forums'];window.__cat='Promotions';
function closeMenu(){document.querySelectorAll('body>div.J-M').forEach(m=>m.remove())}
function targets(){const sel=[...document.querySelectorAll('tr.zA')].filter(r=>r.querySelector('[role=checkbox][aria-checked=true]'));
 if(sel.length)return sel.map(r=>+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000);
 const r=document.querySelector('tr.zA.btb');return r?[+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000]:[]}
function openMenu(){closeMenu();const ids=targets();if(!ids.length)return;
 const m=document.createElement('div');m.setAttribute('role','menu');m.className='J-M';m.style.cssText='position:fixed;left:400px;top:100px;background:#fff;border:1px solid #ccc;z-index:10';
 const inp=document.createElement('input');inp.className='bqf';m.append(inp);
 for(const l of ALL){const cat=CATS.includes(l);const on=cat?window.__cat===l:ids.every(i=>data[i][2].includes(l));const it=document.createElement('div');it.setAttribute('role','menuitemcheckbox');it.title=l;it.textContent=l;it.setAttribute('aria-checked',on?'true':'false');
  it.addEventListener('click',()=>{if(cat){if(!on)window.__cat=l}else for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu()});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input'))openMenu()});
</script>`;
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace('</body>', menu + '</body>');
const errs = [];
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1400, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(6300);
const pick = () => page.evaluate(() => {
  const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
  return r?.querySelector('.lp') ? [...r.querySelectorAll('.lp-i')].filter(i => /^(Social|Promotions)$/.test(i.textContent.trim())).map(i => (i.classList.contains('on') ? '✓' : '') + i.textContent.trim()).sort().join(' ') : null;
});
const click = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-labels').shadowRoot.querySelectorAll('.lp-i')].find(i => i.textContent.trim() === n).click(), name);
await page.evaluate(() => { const r = document.querySelector('tr.zA.btb') ?? document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
await page.keyboard.press('l');
let p = null; for (let i = 0; i < 60 && !p; i++) { await page.waitForTimeout(25); p = await pick(); }
console.log('open', p);
await click('Social');
await page.waitForTimeout(80);
await click('Social'); // a quick second click, as a double click does
await page.waitForTimeout(1500);
const after = await pick();
const cat = await page.evaluate(() => window.__cat);
console.log('after two clicks on Social:', after, '| Gmail has', cat, '| applied', JSON.stringify(await page.evaluate(() => window.__applied)));
if (cat !== 'Social') console.log('FAIL Gmail should have moved it to Social');
if (after !== 'Promotions ✓Social') console.log(`FAIL the picker should show Social ticked and Promotions not: ${after}`);
// A category is not one of the user's labels: no bundle of its own in the panel.
const social = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].some((b) => b.textContent.includes('Social')));
let asBundle = await social();
await page.keyboard.press('Escape');
await page.waitForTimeout(800);
asBundle ||= await social();
if (asBundle) console.log('FAIL Gmail\'s Social category became a bundle in the panel');
console.log('errors', JSON.stringify(errs));
await ctx.close();
