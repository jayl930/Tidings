// The user's own action takes every mail out of the bundle on screen: every
// row ticked in No label, l, a label on (Jay 2026-12-22, Q167); every row
// ticked, then Gmail's own e; l and the label off on a bundle's last
// mail; the Archive button on its row.
// The bundle was gone from the panel with nothing lit and focus on nothing,
// and the next down arrow went to Gmail, which slid its own sidebar out over
// ours. Now it goes on to the next bundle, as e on a whole bundle does. With
// "go to the next one" off the empty list stays, and the arrows go on in the panel.
// An arrow with focus on nothing never gets to Gmail.
// It goes on only once Gmail's toast offers Undo: gone before, Gmail never
// offered it, and z brought nothing back (live 2026-12-22, Q169).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, { bundle, advance = true, all, act, undo }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
  if (!advance) {
    const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
    await sw.evaluate(() => chrome.storage.sync.set({ prefs: { width: 264, collapsed: false, autoCollapse: true, autoAdvance: false, hideEmptyPane: true } }));
  }
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ': ' + e));
  await page.addInitScript(() => {
    for (const [k, v] of [['fake-label-menu', '1'], ['fake-label-out-ms', '900'], ['fake-more-plain', '6'], ['fake-row-buttons', '1'], ['fake-label-toast-ms', '300']]) localStorage.setItem(k, v);
    window.__toGmail = [];
    document.addEventListener('keydown', (e) => e.isTrusted && e.key.startsWith('Arrow') && e.target === document.body && window.__toGmail.push(e.key), true);
  });
  const state = () => page.evaluate(() => {
    const root = document.querySelector('gmail-bundles-panel').shadowRoot, a = document.activeElement;
    const nm = (s) => root.querySelector(s)?.querySelector('.name')?.textContent ?? null;
    return { on: nm('.bun.on'), cur: nm('.bun.cur'), rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset)).length, focus: a.tagName, toGmail: window.__toGmail.length };
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4000);
  await page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), bundle);
  await page.waitForTimeout(3000);
  // Our own label fill in No label ticks rows itself.
  await page.waitForFunction(() => !document.body.classList.contains('gb-relabel-toast'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const before = await state();
  if (all) await page.evaluate(() => { for (const r of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')) if (r.offsetParent) r.querySelector('[role=checkbox]').setAttribute('aria-checked', 'true'); });
  await page.waitForTimeout(200);
  if (act === 'e') await page.keyboard.press('e');
  else if (act === 'button') {
    const at = await page.evaluate(() => { const b = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find((r) => r.offsetParent).querySelector('li.brq').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await page.mouse.click(...at);
    await page.waitForTimeout(600);
    const soon = await state();
    if (soon.on === bundle) console.log(`FAIL ${name}: still there 0.6s after the click`);
  }
  else {
    await page.keyboard.press('l');
    await page.waitForTimeout(700);
    await page.keyboard.type(act);
    await page.waitForTimeout(250);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);
    await page.keyboard.press('Escape');
  }
  // An Undo comes soon after: a label fill in the next bundle would take Gmail's Undo.
  await page.waitForTimeout(undo ? 1600 : 3500);
  const after = await state();
  let back = null;
  if (undo) {
    await page.keyboard.press('z');
    await page.waitForTimeout(3500);
    back = await state();
  }
  await page.evaluate(() => (window.__toGmail = []));
  let down = null;
  if (!undo) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(2500);
    down = await state();
  }
  console.log(name, JSON.stringify({ before, after, back, down }));
  if (before.on !== bundle || !before.rows) console.log(`FAIL ${name}: test did not reach the case`);
  if (down?.toGmail) console.log(`FAIL ${name}: the down arrow went to Gmail`);
  if (advance) {
    if (!after.on || after.on === bundle || !after.rows) console.log(`FAIL ${name}: no next bundle on screen`);
  } else {
    if (after.rows) console.log(`FAIL ${name}: moved on with the setting off`);
    if (!down.on || !down.rows) console.log(`FAIL ${name}: the down arrow showed no bundle`);
  }
  if (back && (back.on !== bundle || back.rows !== before.rows)) console.log(`FAIL ${name}: z did not bring the bundle back`);
  await ctx.close();
}
await Promise.all([
  run('all ticked, label on', { bundle: 'No label', all: true, act: 'news' }),
  run('all ticked, label on, z', { bundle: 'No label', all: true, act: 'news', undo: true }),
  run('all ticked, label on, setting off', { bundle: 'No label', all: true, act: 'news', advance: false }),
]);
await Promise.all([
  run('all ticked, e', { bundle: 'Acme', all: true, act: 'e', undo: true }),
  run('all ticked, e, then down', { bundle: 'Newsletters', all: true, act: 'e' }),
  run('last mail, its row button', { bundle: 'Acme', act: 'button', undo: true }),
  run('last mail, label off', { bundle: 'Receipts', act: 'receipts', undo: true }),
]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
