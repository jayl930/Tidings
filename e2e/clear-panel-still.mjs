// A bundle cleared from the list, the next one just under the panel's edge: once the cleared one has
// folded away it is in view, so the panel does not scroll. It was brought into view where it still
// showed, before its glide up: every button jumped 20-35px (live 2026-12-23, 3 of 3, Q298).
// And ↓ in the panel still brings a bundle under the edge into view.
// node e2e/clear-panel-still.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run() {
  const key = 'e';
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${key}: ${e}`));
  await page.addInitScript(() => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1 })) localStorage.setItem(k, String(v));
    document.addEventListener('keydown', (e) => {
      if (['x', 'e', '#', 'j'].includes(e.key)) for (const end = performance.now() + 60; performance.now() < end;);
    });
  });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Receipts')).click());
  await page.waitForTimeout(2500);
  // The last bundle hangs 20px under the panel's edge.
  const cut = await page.evaluate(() => {
    const p = document.querySelector('gmail-bundles-panel').shadowRoot, box = p.querySelector('.list'), last = [...p.querySelectorAll('.bun')].at(-1);
    Object.assign(box.style, { flex: 'none', height: `${last.getBoundingClientRect().bottom - box.getBoundingClientRect().top - 20}px` });
    box.scrollTop = 0;
    window.__tops = [];
    const f = () => {
      const now = [...p.querySelectorAll('.bun:not(.leaving)')];
      window.__tops.push([box.scrollTop, Math.round(now[1].getBoundingClientRect().top), p.querySelector('.bun.on')?.textContent]);
      requestAnimationFrame(f);
    };
    f();
    return { last: last.textContent, room: box.scrollHeight - box.clientHeight };
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(2200);
  const seen = await page.evaluate(() => window.__tops);
  const lit = seen.at(-1)[2], scrolls = [...new Set(seen.map((x) => x[0]))], tops = [...new Set(seen.map((x) => x[1]))];
  console.log(JSON.stringify({ cut, lit, scrolls, tops }));
  if (lit !== cut.last) fails.push(`the next bundle is ${lit}, not ${cut.last}`);
  if (scrolls.length > 1 || tops.length > 1) fails.push(`the panel scrolled: ${scrolls}, first bundle at ${tops}`);
  // ↑ ↓ to one under the edge.
  const under = await page.evaluate(() => {
    const p = document.querySelector('gmail-bundles-panel').shadowRoot, box = p.querySelector('.list'), last = [...p.querySelectorAll('.bun')].at(-1);
    box.style.height = `${last.getBoundingClientRect().top - box.getBoundingClientRect().top + 5}px`;
    box.scrollTop = 0;
    box.focus();
    return true;
  });
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(900);
  const inView = await page.evaluate(() => {
    const p = document.querySelector('gmail-bundles-panel').shadowRoot, box = p.querySelector('.list').getBoundingClientRect(), last = [...p.querySelectorAll('.bun')].at(-1);
    const r = last.getBoundingClientRect();
    return { on: last.classList.contains('cur'), out: Math.round(Math.max(0, r.bottom - box.bottom, box.top - r.top)) };
  });
  console.log(JSON.stringify(inView));
  if (under && (!inView.on || inView.out > 1)) fails.push(`↓ to the last bundle: ${inView.out}px of it out of view, cursor on it ${inView.on}`);
  await ctx.close();
}
await run();
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
