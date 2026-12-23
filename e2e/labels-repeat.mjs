// The label picker, used again and again (Jay 2026-12-16, Dia 1.0.184):
// - add one and take another off without it closing;
// - l opens it a second and a third time, after an add and after a remove;
// - l on an open email is ours, also with focus on a button of the bundles
//   panel (its fold button) or with a hidden Gmail popup left in the page
//   (Gmail's image viewer stays as a hidden [role=dialog]): Gmail's old label
//   menu came up instead, and l stopped working;
// in the list and on an open email, with Gmail's right split and without.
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
function openMenu(){closeMenu();const ids=targets();if(!ids.length)return;
 const m=document.createElement('div');m.setAttribute('role','menu');m.className='J-M';m.style.cssText='position:fixed;left:400px;top:100px;background:#fff;border:1px solid #ccc;z-index:10';
 const inp=document.createElement('input');inp.className='bqf';m.append(inp);
 for(const l of ALL){const on=ids.every(i=>data[i][2].includes(l));const it=document.createElement('div');it.setAttribute('role','menuitemcheckbox');it.title=l;it.textContent=l;it.setAttribute('aria-checked',on?'true':'false');
  it.addEventListener('click',()=>{for(const i of ids){const ls=data[i][2];if(on)ls.splice(ls.indexOf(l),1);else ls.push(l);chipRow(data[i],l,!on)}window.__applied=(window.__applied||[]).concat([(on?'-':'+')+l]);closeMenu()});m.append(it)}
 inp.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();e.stopPropagation()}});
 document.body.append(m);inp.focus()}
document.addEventListener('keydown',e=>{if(e.keyCode===76&&!e.target.closest?.('input')){window.__gmailL=(window.__gmailL||0)+(e.isTrusted?1:0);openMenu()}});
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
  page.on('pageerror', e => errs.push(String(e)));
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
  const gmailMenuVisible = () => page.evaluate(() => { const m = document.querySelector('body>div.J-M'); return !!m && getComputedStyle(m).opacity !== '0'; });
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

  // 1. The list: add two, take one off, all without the picker closing.
  await focusRow();
  let p = await l('list 1');
  const a0 = (await applied()).length;
  await choose('rec');
  p = await pick();
  if (!p) fail('the picker closed after adding a label');
  else {
    if (!p.items.some(x => x.startsWith('✓Receipts'))) fail('Receipts should show as on after adding it', JSON.stringify(p.items));
    if (p.focus !== 'INPUT') fail('focus should stay in the search box after a pick, is', p.focus);
  }
  // The text is selected after a pick: the next name typed replaces it.
  await choose('tra');
  p = await pick();
  if (!p) fail('the picker closed after the second pick');
  else if (p.q !== 'tra') fail('the next name typed should replace the last one, box has', JSON.stringify(p.q));
  await choose('rec');
  p = await pick();
  if (!p) fail('the picker closed after taking a label off');
  const did = (await applied()).slice(a0);
  console.log(tag, 'list: applied', JSON.stringify(did), 'picker', JSON.stringify(p?.items));
  if (did.join(' ') !== '+Receipts +Travel -Receipts') fail('expected +Receipts +Travel -Receipts in Gmail, got', JSON.stringify(did));
  await esc('list 1');
  const f1 = await page.evaluate(() => document.activeElement?.tagName);
  if (f1 !== 'TR') fail('after Esc focus should be back on the row, is', f1);

  // 2. Again, after an add: l opens it, with the labels as they are now.
  p = await l('list 2, after an add');
  if (p && !p.items.some(x => x.startsWith('✓Travel'))) fail('Travel should show as on when the picker opens again');
  if (p && p.items.some(x => x.startsWith('✓Receipts'))) fail('Receipts should show as off when the picker opens again');
  // 3. And after a remove.
  await choose('tra');
  await esc('list 2');
  p = await l('list 3, after a remove');
  if (p && p.items.some(x => x.startsWith('✓Travel'))) fail('Travel should show as off after taking it off');
  await esc('list 3');

  // 4. Focus on a button of the bundles panel (its fold button, after a click there).
  const btn = await page.evaluate(() => {
    const r = document.querySelector('gmail-bundles-panel').shadowRoot;
    const b = r.querySelector('button');
    b?.focus();
    return b ? (r.activeElement === b ? 'BUTTON' : 'not focused') : 'none';
  });
  if (btn !== 'BUTTON') fail('test setup: no panel button to focus', btn);
  p = await l('list, focus on a panel button');
  await esc('panel button');

  // 5. A popup Gmail closed but left in the page, hidden (its image viewer).
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'gone-viewer'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-hidden', 'true');
    // Laid out, as live (not position:fixed: its offsetParent is the page).
    d.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;visibility:hidden;opacity:0';
    d.innerHTML = '<div style="height:400px"></div>';
    document.body.append(d);
  });
  await focusRow();
  p = await l('list, hidden popup in the page');
  await esc('hidden popup');

  // 6. An open email.
  await focusRow();
  const subj = await page.evaluate(() => document.querySelector('tr.zA.btb [name]')?.getAttribute('name'));
  await page.keyboard.press(split ? 'ArrowRight' : 'o');
  await page.waitForTimeout(900);
  const open = await page.evaluate(() => [...document.querySelectorAll('h2.hP')].some(h => h.offsetParent && h.getBoundingClientRect().height > 0));
  if (!open) fail('test setup: the email did not open');
  for (let round = 1; round <= 3; round++) {
    p = await l(`email ${round}`);
    if (round === 1 && p && split && !(p.ctx ?? '').includes(subj ?? '?')) fail('the picker should name the open email', JSON.stringify(p.ctx), subj);
    const b0 = (await applied()).length;
    await choose('acme');
    await choose('acme');
    if (!(await pick())) fail(`the picker closed after a pick on the open email (${round})`);
    const d = (await applied()).slice(b0);
    if (d.join(' ') !== '+3.Clients/1. Active/Acme -3.Clients/1. Active/Acme') fail(`expected Acme added then taken off (${round}), got`, JSON.stringify(d));
    await esc(`email ${round}`);
  }
  // l with the keyboard on the panel's fold button, an email open (Jay's case).
  await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('button')?.focus());
  p = await l('email, focus on a panel button');
  await esc('email, panel button');
  // With Gmail's hidden image viewer in the page, Esc still closes the email.
  if (split) {
    await focusRow();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
    const still = await page.evaluate(() => [...document.querySelectorAll('.Nu.S3 h2.hP')].some(h => h.offsetParent && h.getBoundingClientRect().height > 0));
    if (still) fail('Esc did not close the email with a hidden Gmail popup in the page');
  }
  await page.screenshot({ path: `${out}/labels-repeat-${split ? 'split' : 'nosplit'}.png` });
  await ctx.close();
}

await run(false);
await run(true);
console.log('errors', JSON.stringify(errs));
