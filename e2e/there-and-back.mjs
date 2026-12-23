// Reading in the right split: ↓ and straight back, by ↑ or by a click on the
// row of the email still in the pane. Gmail swaps the email ~50-150ms after
// the key, so it can show the same one all along (or again), and "the next
// email is in" never came: the pane stood blank, or under a still copy that
// does not scroll, for 2.5s (QA Q277, 2026-12-22). Or Gmail, back on the row of
// the email it still shows, loads nothing, and the one of the ↓ comes after all:
// the list was on one email and the pane on the next (live, 5 of 5, Q279).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-more-news', '6'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
// As live, a click takes Gmail's cursor along.
await page.evaluate(() => document.addEventListener('click', (e) => { const r = e.target.closest('div[role=main]:not(#gb-snap) tr.zA'); if (!r) return; document.querySelectorAll('tr.zA.btb').forEach((x) => x.classList.remove('btb')); r.classList.add('btb'); }, true));
const rowAt = (n) => page.evaluate((n) => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent)[n]; const b = r.querySelector('[name]').getBoundingClientRect(); return { x: b.left + 5, y: b.top + b.height / 2, id: r.querySelector('[data-thread-id]').getAttribute('data-thread-id').replace('#', '') }; }, n);
const open = async (n) => { const r = await rowAt(n); await page.mouse.click(r.x, r.y); await page.waitForTimeout(1500); return (await rowAt(n)); };
const watch = () => page.evaluate(() => {
  window.__f = []; const t0 = performance.now();
  const loop = () => {
    const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent);
    const c = pane?.firstElementChild;
    // The highlight sliding to its new row stays under the rows as long as it is there: it hid the new row's text for 120ms (Q280).
    const mark = document.querySelector('.gb-cursor-copy'), table = mark?.parentElement.querySelector('table.F');
    if (mark && !(getComputedStyle(table).position === 'relative' && getComputedStyle(table).zIndex === '1')) window.__over = true;
    window.__f.push({ t: Math.round(performance.now() - t0), id: pane?.querySelector('h2.hP')?.dataset.threadPermId ?? null, o: c ? +getComputedStyle(c).opacity : 0, copy: !!document.getElementById('gb-pane-freeze') });
    if (performance.now() - t0 < 2000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
for (const [name, gap, back, held] of [['↓ ↑', 40, 'key'], ['↓ ↑', 120, 'key'], ['↓ ↑', 250, 'key'], ['↓ click', 40, 'click'], ['↓ click', 250, 'click'], ['↓ ↑, one swap for both', 40, 'key', 'fake-j-held'], ['↓ ↑, the email of the ↓ still comes', 40, 'key', 'fake-j-back'], ['↓ ↑, the email of the ↓ still comes', 100, 'key', 'fake-j-back']]) {
  const at = await open(2);
  await page.evaluate((k) => { localStorage.removeItem('fake-j-held'); if (k) localStorage.setItem(k, '180'); }, held);
  await watch();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(gap);
  if (back === 'key') await page.keyboard.press('ArrowUp'); else await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(2200);
  const f = await page.evaluate(() => window.__f);
  const last = f.findLast((x) => x.copy || x.o < 1 || x.id !== at.id);
  console.log(name, gap, 'the email is there, still and clear, from', last?.t ?? 0, 'ms', JSON.stringify(f.at(-1)));
  if (f.at(-1).id !== at.id) console.log(`FAIL ${name} ${gap}: the pane shows ${f.at(-1).id}, not ${at.id}`);
  else if (last?.t > gap + 900) console.log(`FAIL ${name} ${gap}: the pane stood blank or frozen until ${last.t}ms`);
}
const left = await page.evaluate(() => ({ over: !!window.__over, marks: document.querySelectorAll('.gb-cursor-copy').length, style: document.querySelector('div[role=main]:not(#gb-snap) table.F').getAttribute('style') ?? '' }));
if (left.over) console.log('FAIL the sliding highlight stood over the text of the rows');
if (left.marks || /z-index/.test(left.style)) console.log('FAIL the highlight left something behind', JSON.stringify(left));
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close(); process.exit(0);
