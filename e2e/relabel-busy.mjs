// While a label is filled in (out of sight, under a second), the user can
// still act (QA 2026-12-14: keys pressed then were lost). A key for the list
// waits and runs once the fill is done; a bundle picked in the panel shows at
// once, and Gmail goes there once the label is back on. The label is never
// left off.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
// Gmail's label menu comes 400ms after l here, so there is time to press a key meanwhile.
await ctx.addInitScript(() => { try { localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-menu-delay', '400'); } catch {} });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
let fail = false;
const bad = (...m) => { console.log('FAIL', ...m); fail = true; };
const center = (name) => page.evaluate((name) => { const r = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, name);
const fillStarts = () => page.waitForFunction(() => document.body.classList.contains('gb-relabel'), null, { timeout: 10000, polling: 'raf' }).then(() => true, () => false);
const fillEnds = () => page.waitForFunction(() => !document.body.classList.contains('gb-relabel'), null, { timeout: 10000 }).then(() => true, () => false);
const cursor = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].findIndex((r) => r.classList.contains('btb')));
const header = () => page.evaluate(() => document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '');

async function openWork() {
  await page.goto('about:blank'); // a fresh Gmail page: another goto that only changes the hash wouldn't reload it
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(2500);
  await page.evaluate(() => { location.hash = '#inbox'; });
  await page.waitForTimeout(2500);
  const at = await center('Work');
  await page.mouse.click(at[0], at[1]);
  await page.mouse.move(at[0] + 300, at[1] + 200);
  return fillStarts();
}

// 1. j pressed while the label is being filled in: it runs after.
if (!(await openWork())) bad('the fill never started (1)');
else {
  const before = await cursor();
  await page.keyboard.press('j');
  const mid = await page.evaluate(() => document.body.classList.contains('gb-relabel'));
  await fillEnds();
  await page.waitForTimeout(400);
  const after = await cursor();
  const r = await page.evaluate(() => ({ clicks: (window.__labelClicks || []).join(' '), d: data[2] }));
  console.log('1. cursor', before, '->', after, '| key pressed during the fill', mid, '| label clicks', r.clicks);
  if (!mid) bad('test setup: the key came after the fill');
  if (after !== before + 1) bad('j pressed during the fill was lost');
  if (r.clicks !== '-Work +Work' || !r.d[2].includes('Work')) bad('the Work label was not filled in (1)', r.clicks);
}

// 2. A bundle picked while the label is being filled in (Gmail's menu is on its way): shows at
// once, Gmail goes there once the label is back on.
if (!(await openWork())) bad('the fill never started (2)');
else {
  const at = await center('Newsletters');
  await page.waitForTimeout(150);
  // Every frame from the click: header, the rows on screen, Gmail's address, the fill.
  await page.evaluate(() => {
    window.__f = [];
    window.addEventListener('pointerdown', () => { window.__t0 = performance.now(); }, { capture: true, once: true });
    const tick = () => {
      const snap = [...document.querySelectorAll('#gb-snap tr.zA')];
      const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent);
      window.__f.push({ t: performance.now(), header: document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '', rows: (snap.length ? snap : real).map((r) => r.querySelector('.bog')?.textContent).sort().join('+'), hash: decodeURIComponent(location.hash), filling: document.body.classList.contains('gb-relabel') });
      if (window.__f.length < 400) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.mouse.click(at[0], at[1]);
  await fillEnds();
  await page.waitForTimeout(1500);
  const f = await page.evaluate(() => window.__f.filter((x) => x.t >= window.__t0).map((x) => ({ ...x, t: Math.round(x.t - window.__t0) })));
  const first = f[0] ?? {};
  const soon = f.find((x) => x.header === 'Newsletters') ?? {};
  const went = f.find((x) => /label:newsletters/i.test(x.hash));
  const fillEnd = f.find((x) => !x.filling);
  const end = { header: await header(), hash: await page.evaluate(() => decodeURIComponent(location.hash)) };
  const r = await page.evaluate(() => ({ clicks: (window.__labelClicks || []).join(' '), d: data[2] }));
  console.log('2. header Newsletters at', soon.t, 'ms with rows', soon.rows, '| fill done at', fillEnd?.t, 'ms | Gmail sent there at', went?.t, 'ms | label clicks', r.clicks);
  const mixed = f.filter((x) => x.header === 'Newsletters' && !/AI chips|Browsers/.test(x.rows));
  if (mixed.length) bad('Newsletters header over other rows', mixed.length, 'frames', JSON.stringify(mixed[0]));
  if (went && fillEnd && went.t < fillEnd.t) bad('Gmail went to the picked bundle before the fill was done');
  if (soon.t === undefined || soon.t > 100) bad('the picked bundle did not show at once', soon.t);
  soon.filling = first.filling;
  if (!soon.filling) bad('test setup: the click came after the fill');
  if (!/label:newsletters/i.test(end.hash) || end.header !== 'Newsletters') bad('Gmail did not go to the picked bundle after the fill', end.hash);
  if (r.clicks !== '-Work +Work' || !r.d[2].includes('Work') || r.d[4]) bad('the Work label was left off or not filled in (2)', r.clicks);
}

// 3. Arrow keys in the panel during the fill, away and straight back: the
// bundle's rows stay up the whole time (Gmail's ticked rows never show),
// Gmail stays where it is, and the label is filled in.
{
  // Into the panel first, then wait for the fill to start there.
  await page.goto('about:blank');
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(2500);
  await page.evaluate(() => { location.hash = '#inbox'; });
  await page.waitForTimeout(2500);
  const at = await center('Work');
  await page.mouse.click(at[0], at[1]);
  await page.mouse.move(at[0] + 300, at[1] + 200);
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowLeft');
  if (!(await fillStarts())) bad('the fill never started (3)');
  else {
    await page.evaluate(() => {
      window.__f = [];
      const tick = () => {
        const snap = document.querySelectorAll('#gb-snap tr.zA').length;
        const ticked = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && getComputedStyle(r).visibility !== 'hidden' && r.querySelector('[role=checkbox][aria-checked=true]')).length;
        window.__f.push({ snap, ticked, hash: decodeURIComponent(location.hash), filling: document.body.classList.contains('gb-relabel') });
        if (window.__f.length < 300) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(60);
    await page.keyboard.press('ArrowUp');
    await fillEnds();
    await page.waitForTimeout(1500);
    const f = await page.evaluate(() => window.__f);
    const shown = f.filter((x) => x.ticked && !x.snap);
    const r = await page.evaluate(() => ({ clicks: (window.__labelClicks || []).join(' '), d: data[2] }));
    const end = { header: await header(), hash: await page.evaluate(() => decodeURIComponent(location.hash)) };
    console.log('3. frames', f.length, '| frames showing ticked rows', shown.length, '| end', JSON.stringify(end), '| label clicks', r.clicks);
    if (shown.length) bad('Gmail\'s ticked rows showed while passing back over the bundle', JSON.stringify(shown[0]));
    if (!/label:work/i.test(end.hash) || end.header !== 'Work') bad('did not stay on Work', JSON.stringify(end));
    if (f.some((x) => !/label:work/i.test(x.hash))) bad('Gmail left Work during the fill');
    if (r.clicks !== '-Work +Work' || !r.d[2].includes('Work')) bad('the Work label was not filled in (3)', r.clicks);
  }
}

// 4. A bundle picked in the moment the label is off (its menu opens again to put it back):
// the click was dropped with every other one (QA 2026-12-22, Q266).
if (!(await openWork())) bad('the fill never started (4)');
else {
  const at = await center('Newsletters');
  const off = await page.waitForFunction(() => (window.__labelClicks || []).join(' ') === '-Work', null, { timeout: 5000, polling: 'raf' }).then(() => true, () => false);
  if (!off) bad('test setup: never saw the label off');
  await page.mouse.click(at[0], at[1]);
  await page.waitForTimeout(100);
  const soon = { header: await header(), clicks: await page.evaluate(() => (window.__labelClicks || []).join(' ')) };
  await fillEnds();
  await page.waitForTimeout(1500);
  const end = { header: await header(), hash: await page.evaluate(() => decodeURIComponent(location.hash)) };
  const r = await page.evaluate(() => ({ clicks: (window.__labelClicks || []).join(' '), d: data[2] }));
  console.log('4. 100ms after the click', JSON.stringify(soon), '| end', JSON.stringify(end), '| label clicks', r.clicks);
  if (soon.clicks !== '-Work') bad('test setup: the label was back on already');
  if (soon.header !== 'Newsletters') bad('the bundle picked while the label was off did not show');
  if (!/label:newsletters/i.test(end.hash) || end.header !== 'Newsletters') bad('Gmail did not go to the bundle picked while the label was off', JSON.stringify(end));
  if (r.clicks !== '-Work +Work' || !r.d[2].includes('Work')) bad('the Work label was left off (4)', r.clicks);
}

// 5. Another click in that moment (a button of Gmail's, its search box): kept off while the
// label is off, and done right after, once. It was lost (QA 2026-12-22, Q270).
for (const what of ['button', 'field']) {
  if (!(await openWork())) { bad('the fill never started (5)'); continue; }
  await page.evaluate((what) => {
    const el = document.createElement(what === 'field' ? 'input' : 'div');
    el.id = 'fake-target';
    el.style.cssText = 'position:fixed;right:20px;bottom:20px;width:60px;height:30px;background:#888;z-index:9';
    window.__got = [];
    for (const t of ['mousedown', 'click']) el.addEventListener(t, () => window.__got.push(t + ':' + ((window.__labelClicks || []).at(-1) ?? '')));
    document.body.append(el);
  }, what);
  const off = await page.waitForFunction(() => (window.__labelClicks || []).join(' ') === '-Work', null, { timeout: 5000, polling: 'raf' }).then(() => true, () => false);
  if (!off) bad('test setup: never saw the label off (5)');
  await page.mouse.click(1280 - 50, 800 - 35);
  const at = await page.evaluate(() => window.__got.join(' '));
  await fillEnds();
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ got: window.__got.join(' '), focus: document.activeElement?.id, clicks: (window.__labelClicks || []).join(' '), d: data[2] }));
  console.log('5.', what, 'at the click', JSON.stringify(at), '| after the fill', JSON.stringify(r));
  if (at) bad(what, 'the click got through while the label was off');
  if (r.got !== 'mousedown:+Work click:+Work') bad(what, 'the click was not done once after the fill:', r.got);
  if (what === 'field' && r.focus !== 'fake-target') bad('the field clicked has no focus');
  if (r.clicks !== '-Work +Work' || !r.d[2].includes('Work')) bad('the Work label was left off (5)', r.clicks);
}
console.log(fail ? '' : 'ok', 'errors', JSON.stringify(errs));
if (errs.length) fail = true;
await ctx.close();
if (fail) process.exit(1);
