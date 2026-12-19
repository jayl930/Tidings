// Right split: Gmail re-opens the last email by itself when the list's
// selection goes from ticked to none (QA 2026-12-14, R1: 5 of 5 live, plain
// Gmail too). e on a row, d and the label picker tick rows out of sight, so
// a mail opened on its own, was marked read and the panel folded. Now that
// email never shows: the pane stays hidden, the panel stays wide, and it is
// closed again. An email the user opens right after still opens.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
// Our trace, printed when a case fails.
const trace = []; page.on('console', (m) => { const t = m.text(); if (/selection|re-opened|claimed|slide out|dragged/.test(t)) trace.push(t.replace(/^.*?dbg /, '').slice(0, 120)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-reopen', '1'); localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-row-menu', '1'); localStorage.setItem('gb-debug', '1'); localStorage.setItem('fake-more-news', '6'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

// Every painted frame: is an email on screen, how wide is the panel.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const r = pane?.getBoundingClientRect();
    const email = !!pane && r.width > 0 && getComputedStyle(pane).visibility !== 'hidden' && !!pane.querySelector('h2.hP');
    const s = { email, slot: Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().width) };
    const p = f[f.length - 1];
    if (!p || p.email !== s.email || p.slot !== s.slot) f.push({ t: Math.round(performance.now() - t0), ...s });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);
const paneHolds = () => page.evaluate(() => !!document.querySelector('div[role=main] .Nu.S3 h2.hP'));
const wide = await page.evaluate(() => Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().width));

// Open an email and close it: from now on Gmail re-opens it on a selection change.
await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
if (!(await paneHolds())) console.log('FAIL the email did not open with →');
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1500);
if (await paneHolds()) console.log('FAIL the email did not close with ←');

const check = async (name, act, ms = 2200) => {
  const before = await page.evaluate(() => window.__reopens);
  trace.length = 0;
  const s = sample(ms);
  await act();
  const frames = await s;
  const reopens = (await page.evaluate(() => window.__reopens)) - before;
  console.log(name, 'reopens by Gmail', reopens, 'frames', JSON.stringify(frames));
  if (!reopens) console.log('FAIL', name, ': the fake Gmail did not re-open (test is not testing anything)');
  if (frames.some((f) => f.email)) console.log('FAIL', name, ': an email showed by itself', JSON.stringify(trace));
  if (frames.some((f) => f.slot !== wide)) console.log('FAIL', name, ': the panel moved');
  await page.waitForTimeout(300);
  if (await paneHolds()) console.log('FAIL', name, ': the re-opened email was left in the pane');
  const focus = await page.evaluate(() => document.activeElement?.closest?.('tr.zA') ? 'row' : document.activeElement?.tagName);
  console.log(name, 'focus after', focus);
};

// 1. e on a row (Gmail: x then e).
await check('e on a row', async () => {
  await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
  await page.keyboard.press('e');
});
await page.waitForTimeout(500);
// 2. The label picker: it ticks the row, and unticks it when it closes.
await check('label picker', async () => {
  await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
});
await page.waitForTimeout(500);
// 3. Ticking a row by hand and unticking it (Gmail's own x x).
await check('x x', async () => {
  await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
  await page.keyboard.press('x');
  await page.waitForTimeout(200);
  await page.keyboard.press('x');
});

await page.waitForTimeout(500);
const rowAt = () => page.evaluate(() => { const b = document.querySelector('#tb tr.zA [name]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
// 4. Dragging a row and letting go anywhere: Gmail ticks it as the drag starts and brings the last email back at once,
// then unticks it on the drop and brings it back again ~100ms after our u (live 2026-12-19: it showed 1.5s later).
await check('drag a row', async () => {
  const p = await rowAt();
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - 60, p.y - 40, { steps: 4 });
  await page.mouse.move(40, 200, { steps: 4 });
  await page.waitForTimeout(110);
  await page.mouse.up();
  // Closed again soon after Gmail's second re-open, not left hidden in the pane until the guard runs out.
  await page.waitForTimeout(800);
  if (await paneHolds()) console.log('FAIL drag a row : the second re-open was still in the pane 0.8s after the drop');
}, 2600);
await page.waitForTimeout(500);
// 5. A right-click on a row (Gmail ticks it and shows its menu), the menu closed, the row unticked (live 2026-12-18, Q29).
await check('right-click', async () => {
  const p = await rowAt();
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#tb tr.zA [role=checkbox][aria-checked=true]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
});
await page.waitForTimeout(500);
// Reply in that menu opens a compose window (live): after it, unticking the row brings nothing back either.
await check('reply, then untick', async () => {
  const p = await rowAt();
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForTimeout(700);
  const item = await page.evaluate(() => { const b = [...document.querySelectorAll('#fake-row-menu [role=menuitem]')].find((i) => i.querySelector('.BS')).getBoundingClientRect(); return { x: b.left + 10, y: b.top + b.height / 2 }; });
  await page.mouse.click(item.x, item.y);
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('.fake-reply-compose')?.remove());
  await page.evaluate(() => document.querySelector('#tb tr.zA [role=checkbox][aria-checked=true]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
});
await page.waitForTimeout(500);
// Several rows ticked by hand, then e: we take them out at once, but Gmail keeps them ticked while it archives (live
// 1.9s for 3 rows, longer than the re-open guard) and only then re-opens the last email (live 2026-12-18, Q46).
await check('tick 3, e (Gmail slow)', async () => {
  await page.evaluate(() => localStorage.setItem('fake-archive-delay', '1900'));
  await page.evaluate(() => [...document.querySelectorAll('#tb tr.zA [role=checkbox]')].slice(0, 3).forEach((c) => c.dispatchEvent(new MouseEvent('click', { bubbles: true }))));
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
  await page.keyboard.press('e');
}, 2800);
await page.evaluate(() => localStorage.removeItem('fake-archive-delay'));
await page.waitForTimeout(500);

// An email the user opens right after a selection change still opens and stays.
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
await page.keyboard.press('x');
await page.waitForTimeout(150);
await page.keyboard.press('x');
await page.waitForTimeout(40);
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1800);
if (!(await paneHolds())) console.log('FAIL an email opened by the user right after an untick did not stay open');
const slot = await page.evaluate(() => Math.round(document.querySelector('.gmail-bundles-slot').getBoundingClientRect().width));
if (slot >= wide) console.log('FAIL the panel did not fold for an email the user opened');
console.log('errors', JSON.stringify(errs));
await ctx.close();
