// e, e in a list while Gmail is busy with each key.
// - The row fades as it slides: its fade ran on the page's own thread, stood still while Gmail had that to
//   itself, and the row slid out at full strength over the next one's text (QA 2026-12-23, Q285).
// - A second e ~0.7s after the first, Gmail's tick on the first row still there: our motion is on screen before
//   Gmail gets any key, the one that clears that tick too. It came 0.5s late (Q286).
// - A list longer than its box by less than a row, not scrolled: the rows above stay where they are (Q287).
// node e2e/row-out-busy.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  viewport: { width: 1280, height: 800 },
});
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [], fails = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => {
  for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 1700 })) localStorage.setItem(k, String(v));
  let drawn = false;
  window.__keys = [];
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    drawn = false;
    requestAnimationFrame(() => setTimeout(() => (drawn = true)));
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!['x', 'e', '*', 'n'].includes(e.key)) return;
    window.__keys.push([e.key, drawn]);
    for (const end = performance.now() + 60; performance.now() < end;);
  });
});
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300); }

// Which rule holds the leaving row's opacity: one with !important keeps the browser from running the fade beside the page.
await page.evaluate(() => (window.__keys = []));
await page.keyboard.press('e');
await page.waitForTimeout(40);
const hard = await page.evaluate(() => {
  const row = document.querySelector('div[role="main"]:not([id]) tr.zA[data-gb-out]');
  if (!row) return null;
  const out = [];
  for (const sh of document.styleSheets) {
    let rules = [];
    try { rules = [...sh.cssRules]; } catch { /* another site's */ }
    for (const r of rules) if (r.selectorText && r.style?.opacity && row.matches(r.selectorText)) out.push(r.style.getPropertyPriority('opacity'));
  }
  return { rules: out, fades: row.getAnimations().map((a) => a.transitionProperty) };
});
console.log('the leaving row', JSON.stringify(hard));
if (!hard?.fades.includes('opacity')) fails.push('the row does not fade');
if (hard?.rules.includes('important')) fails.push('the fade is held by !important: it stands still while Gmail is busy');
await page.waitForTimeout(620);
await page.evaluate(() => (window.__keys = []));
await page.keyboard.press('e');
await page.waitForTimeout(900);
const keys = await page.evaluate(() => window.__keys);
console.log('second e', JSON.stringify(keys));
if (!keys.some(([k]) => k === '*')) fails.push('the first row was not ticked any more: nothing checked');
if (keys.some(([, drawn]) => !drawn)) fails.push(`Gmail had ${keys.find(([, d]) => !d)[0]} before the second e showed anything`);
await page.waitForTimeout(2500);

// The list's box made as tall as its rows, less 10px.
const over = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter((r) => r.offsetParent);
  let s = rows[0].parentElement;
  while (s && !(/(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight)) s = s.parentElement;
  if (!s) return null;
  s.style.flex = 'none';
  s.style.width = `${s.clientWidth}px`;
  s.style.height = `${s.scrollHeight - 10}px`;
  s.scrollTop = 0;
  window.__upper = rows.slice(0, rows.findIndex((r) => r.classList.contains('btb')));
  return { over: s.scrollHeight - s.clientHeight, at: s.scrollTop, upper: window.__upper.length };
});
console.log('list', JSON.stringify(over));
if (!over || over.over < 1 || over.over > 20 || !over.upper) fails.push('the list was not made to fit');
await page.evaluate(() => {
  const tops = window.__upper.map((r) => r.getBoundingClientRect().top);
  window.__moved = 0;
  const t0 = performance.now();
  const look = () => {
    window.__upper.forEach((r, i) => (window.__moved = Math.max(window.__moved, Math.abs(r.getBoundingClientRect().top - tops[i]))));
    if (performance.now() - t0 < 900) requestAnimationFrame(look);
  };
  look();
});
await page.keyboard.press('e');
await page.waitForTimeout(1100);
const moved = await page.evaluate(() => window.__moved);
console.log('rows above moved', moved);
if (moved > 1) fails.push(`the rows above moved ${moved.toFixed(1)}px`);
console.log('errors', JSON.stringify(errs));
if (errs.length) fails.push('page errors');
await ctx.close();
if (fails.length) { console.error('FAIL', fails.join('; ')); process.exit(1); }
console.log('OK');
