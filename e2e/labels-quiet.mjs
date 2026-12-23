// While the label picker is open on a list row, Gmail's mechanics stay out of
// sight (QA C4 2026-12-17, Dia 1.0.196): Gmail's menu needs the row ticked,
// and live the row showed Gmail's blue tick and selected colour, and Gmail's
// toolbar swapped to its bulk actions (Labels pressed) and back on close.
// Every frame (sampled before paint) while the picker is open and closing:
// the row's checkbox looks empty, the row isn't the selected blue, and the
// toolbar on screen is the one from before. Also: the search box reads empty
// with a bundle's email open full view (QA D35: it showed the raw
// "in:inbox label:..." query). Run with l several times in a row.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], out = process.argv[4] ?? '/tmp';
// Gmail as seen live: ticking a row adds x7 and swaps the checkbox's image; the
// toolbar ([gh=tm]) swaps to bulk actions while any row is ticked; l opens the
// label menu on the ticked rows (see labels-repeat.mjs).
const extra = `<style>
tr.zA [role=checkbox]{display:inline-block;width:20px;height:20px;background-image:linear-gradient(rgb(1,2,3),rgb(1,2,3))}
tr.zA [role=checkbox][aria-checked=true]{background-image:linear-gradient(rgb(9,9,9),rgb(9,9,9))}
</style><script>
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('tr.zA [role=checkbox]');if(c){const on=c.getAttribute('aria-checked')!=='true';c.setAttribute('aria-checked',String(on));c.closest('tr').classList.toggle('x7',on)}},true);
new MutationObserver(()=>{const any=!!document.querySelector('tr.zA [role=checkbox][aria-checked=true]');const n=document.getElementById('tbn'),b=document.getElementById('tbb');if(n&&b){n.style.display=any?'none':'';b.style.display=any?'':'none'}}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['aria-checked']});
const ALL=['Newsletters','Work','Receipts','Travel'];
function closeMenu(){document.querySelectorAll('body>div.J-M').forEach(m=>m.remove())}
function targets(){return [...document.querySelectorAll('tr.zA')].filter(r=>r.querySelector('[role=checkbox][aria-checked=true]')).map(r=>+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000)}
function openMenu(){closeMenu();const ids=targets();if(!ids.length)return;
 const m=document.createElement('div');m.setAttribute('role','menu');m.className='J-M';m.style.cssText='position:fixed;left:400px;top:100px;background:#fff;z-index:10';
 const inp=document.createElement('input');inp.className='bqf';m.append(inp);
 for(const l of ALL){const on=ids.every(i=>data[i][2].includes(l));const it=document.createElement('div');it.setAttribute('role','menuitemcheckbox');it.title=l;it.textContent=l;it.setAttribute('aria-checked',on?'true':'false');
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu()});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input'))openMenu()});
</script>`;
// Gmail's full view (as in shift-e-open.mjs): o hides the list while the email is open.
const F = "document.querySelector('table.F').style.display";
const fixture = fs.readFileSync(process.argv[3], 'utf8')
  .replaceAll("if(e.keyCode===79){", `if(e.keyCode===79){${F}='none';`)
  .replace('<div role="main">', '<div role="main"><div gh="tm" class="G-atb" style="height:40px;line-height:40px"><span id="tbn">TB-NORMAL</span><span id="tbb" style="display:none">TB-BULK</span></div>')
  .replace('</body>', extra + '</body>')
  // Gmail's search box (as in search-hint.mjs).
  .replace('<div class="top" style="display:flex;justify-content:flex-end;',
    '<div class="top" style="display:flex;justify-content:space-between;"><form id="qf" style="display:flex;align-items:center;gap:8px"><div style="width:420px;height:20px"><div style="position:relative"><input name="q" placeholder="Ask Gmail" value="in:inbox label:work" style="position:absolute;top:0;left:0;height:20px;font-size:16px;width:420px;border:0;padding:0"></div></div><button type="button">≡</button><button type="button">×</button><button type="button">⌕</button></form></div><div style="display:flex;justify-content:flex-end;');
const errs = [];
const fail = (...a) => console.log('FAIL', ...a);

const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1400, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(6300);

// Pre-paint sampler: rAF toggles a hidden box, its ResizeObserver reads the page after every rAF of the frame.
await page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-50px;top:0;width:1px;height:1px';
  document.body.append(probe);
  window.__frames = [];
  window.__rec = false;
  new ResizeObserver(() => {
    if (!window.__rec) return;
    const row = document.querySelector('tr.zA[data-gb-keep]') ?? document.querySelector('tr.zA.x7');
    const cb = row?.querySelector('[role=checkbox]');
    const real = document.querySelector('div[role="main"]:not([id]) [gh="tm"]');
    const realShown = real && getComputedStyle(real).visibility !== 'hidden';
    const cover = document.getElementById('gb-lp-tb');
    const seen = realShown ? real.innerText.trim() : (cover?.innerText.trim() ?? '(none)');
    window.__frames.push({
      picker: !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp'),
      ticked: !!document.querySelector('tr.zA [role=checkbox][aria-checked=true]'),
      box: cb ? getComputedStyle(cb).backgroundImage : '',
      bg: row ? getComputedStyle(row).backgroundColor : '',
      bar: seen,
    });
  }).observe(probe);
  let w = 1;
  const tick = () => { w = w === 1 ? 2 : 1; probe.style.width = w + 'px'; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});

const pick = () => page.evaluate(() => !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp-i'));
const focusRow = () => page.evaluate(() => { const r = document.querySelector('tr.zA.btb') ?? document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
const BLUE = 'rgb(211, 227, 253)';
for (let round = 1; round <= 3; round++) {
  await focusRow();
  await page.evaluate(() => { window.__frames = []; window.__rec = true; });
  await page.keyboard.press('l');
  let ok = false;
  for (let i = 0; i < 60 && !ok; i++) { await page.waitForTimeout(25); ok = await pick(); }
  if (!ok) { fail(`l did not open the picker (round ${round})`); continue; }
  await page.waitForTimeout(300);
  if (round === 2) {
    await page.keyboard.type('rec');
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const frames = await page.evaluate(() => { window.__rec = false; return window.__frames; });
  const tickedFrames = frames.filter(f => f.ticked);
  if (!tickedFrames.length) fail(`test setup: the row was never ticked (round ${round})`);
  const badBox = frames.filter(f => f.ticked && f.box.includes('9, 9, 9'));
  const badBg = frames.filter(f => f.ticked && f.bg === BLUE);
  const badBar = frames.filter(f => f.bar.includes('TB-BULK') || f.bar === '(none)');
  console.log(`round ${round}: ${frames.length} frames, ${tickedFrames.length} ticked; tick shown ${badBox.length}, blue row ${badBg.length}, bulk/no toolbar ${badBar.length}`);
  if (badBox.length) fail(`Gmail's tick showed in ${badBox.length} frames (round ${round})`);
  if (badBg.length) fail(`the row showed Gmail's selected blue in ${badBg.length} frames (round ${round})`);
  if (badBar.length) fail(`Gmail's bulk toolbar (or no toolbar) showed in ${badBar.length} frames (round ${round})`, JSON.stringify(badBar[0]));
  const end = await page.evaluate(() => ({ cover: !!document.getElementById('gb-lp-tb'), cls: document.body.classList.contains('gb-tb-cover'), keep: !!document.querySelector('[data-gb-keep]'), ticked: !!document.querySelector('tr.zA [role=checkbox][aria-checked=true]') }));
  if (end.cover || end.cls || end.keep || end.ticked) fail(`left behind after closing (round ${round})`, JSON.stringify(end));
}
const did = await page.evaluate(() => window.__applied ?? []);
if (did.filter(x => x.endsWith('Receipts')).join(' ') !== '+Receipts') fail('expected +Receipts applied once, got', JSON.stringify(did));

// D35: the bundle's email open full view: the search box still reads empty.
await focusRow();
await page.keyboard.press('o');
await page.waitForTimeout(2500);
const q = await page.evaluate(() => {
  const i = document.querySelector('input[name="q"]');
  const open = [...document.querySelectorAll('h2.hP')].some(h => h.offsetParent && h.getBoundingClientRect().height > 0);
  return i ? { open, fill: getComputedStyle(i).webkitTextFillColor, cls: document.body.classList.contains('gb-q-bundle'), inBundle: document.body.classList.contains('gb-in-bundle') } : null;
});
console.log('open email full view:', JSON.stringify(q));
if (!q) fail('test setup: no search box');
else {
  if (!q.open) fail('test setup: the email did not open');
  if (q.fill !== 'rgba(0, 0, 0, 0)') fail('the bundle query shows in the search box with its email open full view', JSON.stringify(q));
}
await page.screenshot({ path: `${out}/labels-quiet.png` });
await ctx.close();
console.log('errors', JSON.stringify(errs));
