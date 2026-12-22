// Home as section cards (0.2.23). Fixture rows get stars, importance and the Inbox chip.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], out = process.argv[4] || '/tmp';
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// d[6] starred, d[7] important, d[8] in inbox
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0]", "['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0,0,0,0,1,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td>${d[7]?\'<div class="pG" aria-label="Important because of the people in the conversation."></div>\':\'\'}<div class="ar as">${d[8]?\'<div class="at" title="Inbox">Inbox</div>\':\'\'}${d[2]');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
await page.waitForTimeout(3800);
const state = () => page.evaluate(() => ({
  hash: decodeURIComponent(location.hash),
  on: document.body.classList.contains('gb-home-sections'),
  visual: [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(r => r.querySelector('.bog').textContent + (r.classList.contains('btb') ? '*' : '')),
  heads: [...document.querySelectorAll('.gbh-head')].map(h => h.textContent + '@' + Math.round(h.getBoundingClientRect().top)),
  cards: [...document.querySelectorAll('.gbh-card')].map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)].join('+'); }),
}));
console.log('home', JSON.stringify(await state()));
await page.screenshot({ path: out + '/home.png' });
// Keys: focus the list, then ↓ walks the rows in the order they show.
// Into the list from the panel (→): the cursor starts on the first row shown.
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(200);
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(600);
console.log('entered on', (await state()).visual.find(v => v.endsWith('*')));
const walk = [];
for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); walk.push((await state()).visual.find(v => v.endsWith('*'))); }
await page.keyboard.press('ArrowUp'); await page.waitForTimeout(120); walk.push('↑ ' + (await state()).visual.find(v => v.endsWith('*')));
console.log('walk', walk.join(' | '));
// Unstarring a row: Gmail keeps it on screen until it searches again, and it stays in its card.
const heads = () => page.evaluate(() => [...document.querySelectorAll('td[data-gbh-name]')].map(t => t.dataset.gbhName + ' ' + t.dataset.gbhCount));
console.log('before unstar', JSON.stringify(await heads()));
await page.evaluate(() => { const r = [...document.querySelectorAll('tr.zA')].find(r => r.querySelector('.bog').textContent === 'Receipt'); r.querySelector('td.apU span').setAttribute('aria-label', 'Not starred'); r.appendChild(document.createElement('td')); });
await page.waitForTimeout(800);
console.log('after unstar', JSON.stringify(await heads()), JSON.stringify((await state()).visual));
// e in Home (2026-12-11): the row stays where it is, only its Inbox chip goes, and it ends unticked.
// Act like real Gmail in a search: e keeps the row (ticked) and drops its Inbox chip.
await page.evaluate(() => {
  addEventListener('keydown', (e) => {
    if (e.keyCode !== 69 || e.isTrusted || !location.hash.startsWith('#search')) return;
    e.stopImmediatePropagation();
    const sel = [...document.querySelectorAll('tr.zA')].filter((r) => r.querySelector('[role=checkbox][aria-checked=true]'));
    setTimeout(() => sel.forEach((r) => r.querySelector('div.at[title="Inbox"]')?.remove()), 100);
  }, true);
});
const target = await page.evaluate(() => {
  const r = [...document.querySelectorAll('tr.zA')].find((x) => x.querySelector('div.at[title="Inbox"]'));
  document.querySelector('tr.zA.btb')?.classList.remove('btb');
  r.classList.add('btb'); r.tabIndex = -1; r.focus();
  return r.querySelector('.bog').textContent;
});
const rowState = () => page.evaluate((s) => {
  const r = [...document.querySelectorAll('tr.zA')].find((x) => x.querySelector('.bog').textContent === s);
  return r ? { shown: !!r.offsetParent && getComputedStyle(r).opacity === '1' && !r.hasAttribute('data-gb-out'), inbox: !!r.querySelector('div.at[title="Inbox"]'), ticked: r.querySelector('[role=checkbox]').getAttribute('aria-checked'), keep: r.hasAttribute('data-gb-keep') } : null;
}, target);
const rowsBefore = (await state()).visual.length;
// The panel's counts: the bundles' numbers and the inbox total (live 2026-12-22, Q161: they stayed as they were).
const counts = () => page.evaluate((s) => {
  const r = [...document.querySelectorAll('tr.zA')].find((x) => x.querySelector('.bog').textContent === s);
  const sr = document.querySelector('gmail-bundles-panel').shadowRoot;
  const label = [...r.querySelectorAll('.at')].map((c) => c.textContent).find((t) => t !== 'Inbox') ?? 'No label';
  const b = [...sr.querySelectorAll('.bun')].find((x) => x.textContent.includes(label));
  return { label, n: b ? b.querySelector('.c')?.textContent.trim() || '0' : 'gone', all: sr.querySelector('.sum')?.textContent.match(/\d+(?!.*\d)/)?.[0] };
}, target);
const c0 = await counts();
await page.keyboard.press('e');
const mid = [];
for (let i = 0; i < 6; i++) { await page.waitForTimeout(60); mid.push(await rowState()); }
await page.waitForTimeout(600);
const endState = await rowState();
const rowsAfter = (await state()).visual.length;
console.log('archive in Home', target, JSON.stringify(mid), JSON.stringify(endState), rowsBefore, '->', rowsAfter);
if (mid.some((m) => !m?.shown) || !endState?.shown || endState.inbox || endState.ticked !== 'false' || endState.keep || rowsAfter !== rowsBefore) console.log('FAIL: archived row in Home should stay in place, unticked, without its Inbox chip');
const c1 = await counts();
// Gmail's Undo: the chip is back on the row.
await page.evaluate((s) => {
  const r = [...document.querySelectorAll('tr.zA')].find((x) => x.querySelector('.bog').textContent === s);
  const c = document.createElement('div'); c.className = 'at'; c.title = 'Inbox'; c.textContent = 'Inbox';
  const w = document.createElement('div'); w.className = 'ar as'; w.append(c);
  r.querySelector('.bog').before(w);
}, target);
await page.waitForTimeout(500);
const c2 = await counts();
console.log('panel counts: before', JSON.stringify(c0), 'archived', JSON.stringify(c1), 'undone', JSON.stringify(c2));
const less = c1.n === 'gone' || c1.n === '✓' ? 0 : +c1.n;
if (less !== +c0.n - 1 || +c1.all !== +c0.all - 1) console.log('FAIL: an email archived in Home is still counted in the panel');
if (c2.n !== c0.n || c2.all !== c0.all) console.log('FAIL: after Undo the panel does not count it again');
// Leaving Home takes the sections off.
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);
console.log('work', JSON.stringify(await state()));
console.log('errors', errs);
await ctx.close();
