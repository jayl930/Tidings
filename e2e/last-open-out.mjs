// Reading the last email of a bundle in the right split, e (or d): the next bundle comes, as from the list.
// Gmail's empty list stayed, nothing lit in the panel, the archived email still beside it
// (live 2026-12-23, 3 of 3, Q297). z goes back to the bundle, its email in the list; z before that keeps us there.
// node e2e/last-open-out.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(key, name, count, zAt = 0, sw = {}) {
  const tag = `${key} ${name}`;
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${tag}: ${e}`));
  await page.addInitScript((sw) => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-split-late': 1, ...sw })) localStorage.setItem(k, String(v));
    document.addEventListener('keydown', (e) => {
      if (['x', 'e', '#', 'j'].includes(e.key)) for (const end = performance.now() + 60; performance.now() < end;);
    });
  }, sw);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const look = () => page.evaluate(() => {
    const p = document.querySelector('gmail-bundles-panel').shadowRoot;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !r.hasAttribute('data-gb-out'));
    return {
      lit: p.querySelector('.bun.on')?.textContent ?? null,
      names: [...p.querySelectorAll('.bun')].map((b) => b.textContent),
      open: [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent)?.querySelector('h2.hP')?.checkVisibility({ opacityProperty: true }) ? [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent).querySelector('h2.hP').dataset.threadPermId ?? 'open' : null,
      ids: rows.map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id')),
    };
  });
  await page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), name);
  await page.waitForTimeout(2600);
  const was = await look();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  const reading = await look();
  // The email that left, frame by frame: faded out, it never shows again (Gmail keeps it in the pane a moment longer, Q305).
  await page.evaluate((id) => {
    const strength = (el) => { let o = 1; for (let n = el; n?.nodeType === 1; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o; };
    let faded = false;
    window.__again = [];
    const look = () => {
      const h = [...document.querySelectorAll('div[role=main] h2.hP')].find((h) => h.dataset.threadPermId === id && h.checkVisibility());
      const o = h ? strength(h) : 0;
      if (h && o < 0.05) faded = true;
      if (faded && o > 0.05) window.__again.push(+o.toFixed(2));
      window.__look = requestAnimationFrame(look);
    };
    look();
  }, reading.open);
  for (let i = 0; i < count; i++) {
    if (i) await page.waitForTimeout(900);
    await page.keyboard.press(key);
  }
  if (zAt) {
    // z before we are gone: the email comes back, and we stay with it.
    await page.waitForTimeout(zAt);
    await page.keyboard.press('z');
    await page.waitForTimeout(4500);
    const at = await look();
    console.log(tag, 'z at', zAt, JSON.stringify({ lit: at.lit, ids: at.ids, open: at.open }));
    if (!at.lit?.includes(name) || !at.ids.includes(was.ids.at(-1))) fails.push(`${tag}: z ${zAt}ms later, lit ${at.lit}, ${at.ids}`);
    return void (await ctx.close());
  }
  await page.waitForTimeout(1500);
  const now = await look();
  console.log(tag, JSON.stringify({ was: was.ids, reading: reading.open, lit: now.lit, ids: now.ids, open: now.open }));
  if (was.ids.length !== count) fails.push(`${tag}: ${was.ids.length} emails, not ${count}`);
  if (!reading.open) fails.push(`${tag}: → opened nothing`);
  if (!now.lit || now.lit.includes(name)) fails.push(`${tag}: no next bundle, lit ${now.lit}`);
  if (!now.ids.length || now.ids.some((id) => was.ids.includes(id))) fails.push(`${tag}: the list shows ${now.ids}`);
  if (now.open) fails.push(`${tag}: ${now.open} is still open`);
  const again = await page.evaluate(() => (cancelAnimationFrame(window.__look), window.__again));
  if (count === 1 && again.length) fails.push(`${tag}: the email that left showed again, ${again.length} frames, ${again.slice(0, 4)}`);
  await page.keyboard.press('z');
  await page.waitForTimeout(2500);
  const back = await look();
  console.log(tag, 'z', JSON.stringify({ lit: back.lit, ids: back.ids, open: back.open }));
  if (!back.lit?.includes(name) || !back.ids.includes(was.ids.at(-1))) fails.push(`${tag}: z did not go back, lit ${back.lit}, ${back.ids}`);
  await ctx.close();
}
await Promise.all([run('e', 'Receipts', 1), run('d', 'Receipts', 1), run('e', 'Work', 2), run('e', 'Receipts', 1, 1000, { 'fake-undo-offer-ms': 1500 }), run('e', 'Receipts', 1, 0, { 'fake-split-read': '', 'fake-nav-closes': 70, 'fake-undo-offer-ms': 300 })]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
