// l right after z: the list is searched again under a copy (~3s live) and the
// picker came up only once it was in, nothing showing until then (2026-12-22,
// Q187). It opens at once, on the email the copy's cursor is on.
// It shows the labels as last read meanwhile, and what is picked there is kept (Q192).
// Nothing read since the page loaded: the labels in the inbox (Q197).
// The same before Gmail's Undo has brought the email back for real (Q201).
// And l right after e: Gmail keeps the archived row ticked until it drops it,
// so a label picked fast went on that email too (Q188).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, { undo, keys, late, esc, before = '', offer = 0 }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(([undo, late, offer]) => {
    if (offer) localStorage.setItem('fake-undo-offer-ms', String(offer));
    localStorage.setItem('fake-more-news', '16');
    localStorage.setItem('fake-label-menu', '1');
    if (undo) { localStorage.setItem('fake-route-delay', '2200'); localStorage.setItem('fake-route-hold', '500'); }
    if (late) localStorage.setItem('fake-late-out', String(late));
  }, [undo, late, offer]);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(undo ? 6500 : 5000);
  await page.mouse.click(...(await page.evaluate(() => { const b = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((x) => x.querySelector('.name')?.textContent === 'Newsletters').getBoundingClientRect(); return [b.x + 60, b.y + b.height / 2]; })));
  await page.waitForTimeout(undo ? 4500 : 2500);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120); }
  const labels = () => page.evaluate(() => data.map((d) => d[2].join()));
  const picker = () => page.evaluate(() => !!document.querySelector('gmail-bundles-labels')?.shadowRoot?.querySelector('input'));
  if (before === 'read') {
    // Gmail's labels were read once.
    await page.keyboard.press('l');
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(900);
  }
  const had = await labels();
  await page.keyboard.press('e');
  if (undo) {
    await page.waitForTimeout(offer ? 150 : 1200);
    await page.keyboard.press('z');
    await page.waitForTimeout(offer ? 600 : 300);
  } else await page.waitForTimeout(100);
  const want = await page.evaluate((next) => {
    const rows = [...(document.getElementById('gb-snap') ?? document.querySelector('div[role=main]')).querySelectorAll('tr.zA')];
    const i = rows.findIndex((r) => r.classList.contains('btb'));
    return rows[i + next]?.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop();
  }, keys.length - 1 + (undo ? 0 : 1));
  for (const k of keys) await page.keyboard.press(k);
  const t0 = Date.now();
  while (!(await picker()) && Date.now() - t0 < 5000) await page.waitForTimeout(20);
  const opened = Date.now() - t0;
  if (esc) await page.keyboard.press('Escape');
  else if (before) {
    await page.waitForTimeout(60);
    const listed = await page.evaluate(() => [...document.querySelector('gmail-bundles-labels').shadowRoot.querySelectorAll('[role=option]')].map((o) => o.title).join());
    if (!listed.includes('Receipts')) console.log(`FAIL ${name}: no labels in the picker yet, "${listed}"`);
    await page.keyboard.type('Rec', { delay: 30 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    const on = await page.evaluate(() => document.querySelector('gmail-bundles-labels').shadowRoot.querySelector('[role=option][title=Receipts]')?.getAttribute('aria-checked'));
    if (on !== 'true') console.log(`FAIL ${name}: Receipts does not show as picked`);
    await page.keyboard.press('Escape'); // the change is made all the same
    await page.waitForTimeout(3500);
  } else {
    await page.keyboard.type('Rec');
    await page.keyboard.press('Enter'); // before Gmail's labels are there
    await page.waitForTimeout(3500);
    await page.keyboard.press('Escape');
  }
  await page.waitForTimeout(3500);
  const after = await labels();
  const changed = after.map((l, i) => (l !== had[i] ? `${1000 + i}:${l}` : '')).filter(Boolean).join(' ');
  const ticked = await page.evaluate(() => document.querySelectorAll('div[role=main] tr.zA [role=checkbox][aria-checked=true]').length);
  console.log(name, JSON.stringify({ want, opened, changed, ticked, open: await picker() }));
  const right = esc ? '' : `${want}:Newsletters,Receipts`;
  if (changed !== right) console.log(`FAIL ${name}: changed should be "${right}", is "${changed}"`);
  if (opened > 500) console.log(`FAIL ${name}: the picker came after ${opened}ms`);
  if (ticked || (await picker())) console.log(`FAIL ${name}: something is left open or ticked`);
  await ctx.close();
}
await Promise.all([run('z l', { undo: true, keys: ['l'] }), run('z down l', { undo: true, keys: ['ArrowDown', 'l'] })]);
await Promise.all([run('z l, labels read before, Rec Enter Esc', { undo: true, keys: ['l'], before: 'read' }), run('z l, the first since the page loaded, Rec Enter Esc', { undo: true, keys: ['l'], before: 'first' })]);
await run('e z l before Gmail offers its Undo, Rec Enter Esc', { undo: true, keys: ['l'], before: 'read', offer: 1600 });
await Promise.all([run('z l Esc', { undo: true, keys: ['l'], esc: true }), run('e l, the row still in Gmail', { keys: ['l'], late: 900 })]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
