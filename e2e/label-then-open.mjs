// The bundle's own label taken off with l, name, Enter, Esc, and → at once:
// the next email opens, the labelled one is out of the list. With fast hands
// (all 2026-12-22): → was lost (Q234), opened the email just taken out when the
// bundle had only just been clicked (Q239), and right after e the label was not
// taken off at all while the picker said so (Q236), or went from the archived
// email too when Gmail keeps that one ticked (Q240). l, z, l: the second one put
// the label on (Q241). l l on a copy: the second waited
// ~1s for Gmail's menu, 1 run in 3 (Q242). While Gmail was still at the label,
// → opened the email after the next one (6 of 6 live, Q264).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
const FAKE = { 'fake-split': 1, 'fake-split-read': 1, 'fake-label-menu': 1, 'fake-more-news': 30, 'fake-keep-place': 1, 'fake-late-out': 1700, 'fake-label-out-ms': 900, 'fake-label-toast-ms': 250, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900, 'fake-undo-toast-late': 300 };
async function run(name, { back = false, e = false, first = '', gap = 50, late = 1700, work = 0 }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (x) => errs.push(name + ': ' + x));
  await page.addInitScript((fake) => { for (const [k, v] of Object.entries(fake)) localStorage.setItem(k, String(v)); }, { ...FAKE, 'fake-late-out': late, 'fake-label-work-ms': work });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (n) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), n);
  await bundle('Newsletters');
  await page.waitForTimeout(3800);
  const state = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const root = document.getElementById('gb-snap') ?? document;
    const rows = [...root.querySelectorAll('tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find((p) => p.offsetParent)?.querySelector('h2.hP')?.dataset.threadPermId?.split(':').pop() ?? null };
  });
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150); }
  if (back) {
    await bundle('Work');
    await page.waitForTimeout(100);
    await bundle('Newsletters');
    await page.waitForTimeout(200);
  } else await page.waitForTimeout(500);
  const was = await state(), at = was.ids.indexOf(was.cur), n = e || first === 'l' ? 2 : 1;
  if (e) { await page.keyboard.press('e'); await page.waitForTimeout(gap); }
  const offLabel = async () => {
    await page.keyboard.press('l');
    await page.waitForTimeout(60);
    await page.keyboard.type('newsl', { delay: 15 });
    for (const k of ['Enter', 'Escape']) { await page.waitForTimeout(40); await page.keyboard.press(k); }
  };
  if (first) { await offLabel(); await page.waitForTimeout(100); }
  if (first === 'lz') { await page.keyboard.press('z'); await page.waitForTimeout(200); }
  await offLabel();
  await page.waitForTimeout(50);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(5500);
  const now = await state(), want = was.ids[at + n], out = was.ids.slice(at, at + n);
  const has = (id) => page.evaluate((i) => data[i][2].includes('Newsletters'), +id - 1000);
  const label = await has(was.ids[at + n - 1]), archivedKeeps = !e || (await has(was.ids[at]));
  console.log(name, JSON.stringify({ out, want, pane: now.pane, cur: now.cur, label, archivedKeeps }));
  if (at < 0) console.log(`FAIL ${name}: no cursor: the test proves nothing`);
  if (label) console.log(`FAIL ${name}: the label is still on the email`);
  if (!archivedKeeps) console.log(`FAIL ${name}: the label went from the archived email too`);
  if (out.some((x) => now.ids.includes(x))) console.log(`FAIL ${name}: still in the list`);
  if (now.pane !== want || now.cur !== want) console.log(`FAIL ${name}: open is ${now.pane}, the cursor on ${now.cur}, not ${want}`);
  await ctx.close();
}
await Promise.all([run('l →', {}), run('back, l →', { back: true }), run('e l →', { e: true, gap: 50 })]);
await Promise.all([run('e l → a little later', { e: true, gap: 90 }), run('e l →, Gmail keeps the row', { e: true, gap: 300, late: 600000 })]);
await Promise.all([run('l z l →', { first: 'lz' }), run('back, l l →', { back: true, first: 'l' }), run('l →, Gmail takes a while', { work: 150 })]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
