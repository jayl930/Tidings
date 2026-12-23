// l again and again, fast (Jay 2026-12-17: after a few l, Gmail's old label
// menu came up). Gmail's menu must never show and l must never reach Gmail:
// - after the background label fill that runs when a bundle opens (its
//   Escape went to the page, the menu stayed and showed once the fill ended);
// - l then Esc at once with Gmail slow to bring its menu up, then a key (the
//   menu came up after the picker had gone, and the key ended the watch);
// - l, picks, Esc and ← mashed in the list, with j between, on an open email;
// - ← after a search goes back to all the labels, and closes from there.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], out = process.argv[4] ?? '/tmp';
// Gmail's label menu, as verified live (see labels.mjs): on the ticked rows, else on the open email.
const menu = `<script>
document.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('tr.zA [role=checkbox]');if(c)c.setAttribute('aria-checked',c.getAttribute('aria-checked')==='true'?'false':'true')},true);
const ALL=['Newsletters','Work','Receipts','3.Clients/1. Active/Acme','Travel'];
function closeMenu(){document.querySelectorAll('body>div.J-M').forEach(m=>m.remove())}
function targets(){const sel=[...document.querySelectorAll('tr.zA')].filter(r=>r.querySelector('[role=checkbox][aria-checked=true]'));
 if(sel.length)return sel.map(r=>+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000);
 const h=[...document.querySelectorAll('h2.hP')].find(x=>x.offsetParent);if(!h)return [];
 const perm=h.getAttribute('data-thread-perm-id');if(perm&&perm.includes(':'))return [+perm.split(':')[1]-1000];
 const r=document.querySelector('tr.zA.btb');return r?[+r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':')[1]-1000]:[]}
function openMenu(pre){closeMenu();const ids=pre||targets();if(!ids.length)return;
 const m=document.createElement('div');m.setAttribute('role','menu');m.className='J-M';m.style.cssText='position:fixed;left:400px;top:100px;background:#fff;border:1px solid #ccc;z-index:10';
 const inp=document.createElement('input');inp.className='bqf';m.append(inp);
 for(const l of ALL){const on=ids.every(i=>data[i][2].includes(l));const it=document.createElement('div');it.setAttribute('role','menuitemcheckbox');it.title=l;it.textContent=l;it.setAttribute('aria-checked',on?'true':'false');
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu()});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){if(window.__slowClose)setTimeout(closeMenu,window.__slowClose);else closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input')){window.__gmailL=(window.__gmailL||0)+(e.isTrusted?1:0);if(window.__slow){const t=targets();setTimeout(()=>openMenu(t),window.__slow)}else{openMenu()}}});
</script>`;
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace('</body>', menu + '</body>');
const errs = [];

async function run(split) {
  const tag = split ? '[split]' : '[no split]';
  const fail = (...a) => console.log('FAIL', tag, ...a);
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1400, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('console', m => { if (process.env.TRACE) console.log(Date.now()%100000, m.text().slice(0,160)); });
  page.on('pageerror', e => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('gb-debug', '1'));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  if (split) {
    await page.evaluate(() => localStorage.setItem('fake-split', '1'));
    await page.reload();
  }
  await page.waitForTimeout(2000);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
  // The bundle opens, then a label fill runs in the background: let it finish.
  await page.waitForTimeout(6300);

  const pick = () => page.evaluate(() => {
    const r = document.querySelector('gmail-bundles-labels')?.shadowRoot;
    const lp = r?.querySelector('.lp');
    return lp ? { items: [...r.querySelectorAll('.lp-i')].map(i => (i.classList.contains('on') ? '✓' : '') + i.textContent.trim()), hi: r.querySelector('.lp-i.hi')?.textContent.trim(), q: r.querySelector('input')?.value, focus: r.activeElement?.tagName ?? '', ctx: r.querySelector('.lp-ctx')?.textContent } : null;
  });
  const waitPick = async () => { let p = null; for (let i = 0; i < 60 && !(p && p.items.length); i++) { await page.waitForTimeout(25); p = await pick(); } return p; };
  const waitClosed = async () => { for (let i = 0; i < 60 && (await pick()); i++) await page.waitForTimeout(25); await page.waitForTimeout(150); };
  const gmailMenuVisible = () => page.evaluate(() => { const m = document.querySelector('body>div.J-M'); return !!m && getComputedStyle(m).opacity !== '0' && getComputedStyle(m).visibility !== 'hidden'; });
  // A label fill ran in the background when the bundle opened: Gmail's menu must not be left on screen.
  if (await gmailMenuVisible()) fail("Gmail's label menu left on screen after the label fill");
  const applied = () => page.evaluate(() => window.__applied ?? []);
  const gmailL = () => page.evaluate(() => window.__gmailL ?? 0);
  const focusRow = () => page.evaluate(() => { const r = document.querySelector('tr.zA.btb') ?? document.querySelector('tr.zA'); r.tabIndex = -1; r.focus(); });
  const choose = async (text) => {
    await page.keyboard.type(text);
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
  };
  // l, with the picker expected to open (round n); Gmail's own menu must never show.
  const l = async (n) => {
    const g0 = await gmailL();
    await page.keyboard.press('l');
    const p = await waitPick();
    if (!p) fail(`l did not open the label picker (${n})`);
    if (await gmailMenuVisible()) fail(`Gmail's own label menu showed (${n})`);
    if ((await gmailL()) !== g0) fail(`l reached Gmail (${n})`);
    return p;
  };
  const esc = async (n) => {
    await page.keyboard.press('Escape');
    await waitClosed();
    if (await pick()) fail(`Esc did not close the picker (${n})`);
    await page.waitForTimeout(400);
    if (await gmailMenuVisible()) fail(`Gmail's menu left on screen after closing (${n})`);
  };

  if (process.env.TRACE) await page.evaluate(() => { document.addEventListener('keydown', e => console.log('KEY', e.key, e.isTrusted, performance.now()|0), true); new MutationObserver(() => { const m = document.querySelector('body>div.J-M'); const v = !!m && getComputedStyle(m).opacity !== '0' && getComputedStyle(m).visibility !== 'hidden'; if (v !== window.__v) { window.__v = v; console.log('MENU', v ? 'visible' : 'hidden', performance.now()|0, document.body.className); } }).observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] }); });
  // Gmail's menu seen on screen at any frame, sampled in the page.
  await page.evaluate(() => { window.__seen = []; const tick = () => { const m = document.querySelector('body>div.J-M'); if (m && getComputedStyle(m).opacity !== '0' && getComputedStyle(m).visibility !== 'hidden') window.__seen.push((performance.now()|0)+':'+document.body.className.split(' ').filter(c=>c.startsWith('gb-lp')).join(',')+':'+(document.activeElement?.tagName)+':'+!!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('.lp')); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const report = async (what) => {
    const s = await page.evaluate(() => { const n = window.__seen; window.__seen = []; return n.length ? n.length + ' ' + n.slice(0,12).join(' ') : 0; });
    const g = await gmailL();
    if (s) fail(what, `Gmail's menu visible ${s}`);
    if (g) fail(what, `l reached Gmail ${g}x`);
    await page.evaluate(() => { window.__gmailL = 0; });
  };
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a));
  const cycle = async (n, label) => {
    for (let i = 0; i < n; i++) {
      await page.keyboard.press('l');
      await page.waitForTimeout(rnd(0, 250));
      const how = i % 5;
      if (how === 1) { await page.keyboard.type('rec'); await page.keyboard.press('Enter'); await page.waitForTimeout(rnd(0, 200)); }
      if (how === 2) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); }
      await page.keyboard.press(how === 3 ? 'ArrowLeft' : 'Escape');
      await page.waitForTimeout(rnd(0, 300));
    }
    await page.waitForTimeout(2500);
    await report(label);
  };
  await focusRow();
  await cycle(25, 'list mash');
  await focusRow();
  // j/k between, as you read down a list
  for (let i = 0; i < 10; i++) { await page.keyboard.press('j'); await page.keyboard.press('l'); await page.waitForTimeout(rnd(50, 400)); await page.keyboard.press('Escape'); await page.keyboard.press('j'); await page.waitForTimeout(rnd(0, 200)); }
  await page.waitForTimeout(2500); await report('j + l mash');
  // Gmail slow to bring its menu up: the picker closed before it came, then keys.
  await page.evaluate(() => { window.__slow = 250; });
  await focusRow();
  for (let i = 0; i < 4; i++) { await page.keyboard.press('l'); await page.waitForTimeout(60); await page.keyboard.press('Escape'); await page.waitForTimeout(100); await page.keyboard.press('j'); await page.waitForTimeout(1200); }
  await page.waitForTimeout(2500); await report('slow menu, Esc then j');
  await page.evaluate(() => { window.__slow = 0; });

  // ← goes back: from a search to all the labels, then closes.
  await focusRow();
  await l('← test');
  await page.keyboard.type('rec');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  let p = await pick();
  if (!p) fail('← after a search closed the picker (it should go back to all the labels)');
  else {
    if (p.q !== '') fail('← after a search should empty the box, has', JSON.stringify(p.q));
    if (p.items.length < 5) fail('← after a search should show all the labels again, shows', p.items.length);
  }
  // After a pick the text is selected: ← still goes back to all the labels first.
  await page.keyboard.type('tra');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  p = await pick();
  if (!p) fail('← after a pick closed the picker');
  else if (p.q !== '') fail('← after a pick should empty the box, has', JSON.stringify(p.q));
  await page.keyboard.press('ArrowLeft');
  await waitClosed();
  if (await pick()) fail('← with an empty box should close the picker');
  // l at once after closing (still closing then): it opens again.
  await page.waitForTimeout(600);
  await page.keyboard.press('l');
  await page.waitForTimeout(30);
  await page.keyboard.press('Escape');
  await page.keyboard.press('l');
  if (!(await waitPick())) fail('l right after Esc did not open the picker again');
  await esc('l right after Esc');
  await page.waitForTimeout(2500); await report('← and l right after Esc');

  // Gmail slow to open and to close its menu (live 1.0.213): keys pressed
  // while the picker closes, with focus in Gmail's hidden filter box, are
  // ours. An l there was typed into Gmail's box (the next picker listed only
  // labels starting with L), and a ← after it was lost.
  await page.evaluate(() => { window.__slow = 250; window.__slowClose = 400; });
  const gmailBox = () => page.evaluate(() => [...document.querySelectorAll('body>div.J-M input.bqf')].map(i => i.value).join('|'));
  await focusRow();
  await page.keyboard.press('l');
  await page.waitForTimeout(30);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(320);
  await page.keyboard.press('l');
  let q = await waitPick();
  await page.waitForTimeout(300);
  q = await pick();
  if (!q) fail('l while closing (focus in Gmail\'s box) did not open the picker again');
  else if (q.items.length < 5) fail('l while closing: the picker lists only', JSON.stringify(q.items));
  if ((await gmailBox()).includes('l')) fail('l while closing was typed into Gmail\'s filter box', JSON.stringify(await gmailBox()));
  if (q) await esc('l while closing');
  await page.waitForTimeout(800);
  await focusRow();
  await page.keyboard.press('l');
  await page.waitForTimeout(30);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(320);
  await page.keyboard.press('l');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(1500);
  if (await pick()) { fail('l then ← while closing: the picker opened after the ←'); await esc('cleanup'); }
  if ((await gmailBox()).includes('l')) fail('a key was typed into Gmail\'s hidden filter box', JSON.stringify(await gmailBox()));
  await page.evaluate(() => { window.__slow = 0; window.__slowClose = 0; });
  // l then ← at once, before the picker is on screen to take the ←: it closes.
  await page.waitForTimeout(1500);
  await focusRow();
  await page.keyboard.press('l');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(1500);
  if (await pick()) { fail('l then ← at once: the picker stayed open (the ← was lost)'); await esc('cleanup 2'); }
  await page.waitForTimeout(2500); await report('keys while closing');
  await page.keyboard.press(split ? 'ArrowRight' : 'o');
  await page.waitForTimeout(900);
  await cycle(25, 'email mash');
  await ctx.close();
}
await run(false);
if (!process.env.ONE) await run(true);
console.log('errors', JSON.stringify(errs));
