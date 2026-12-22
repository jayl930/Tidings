// Right split, on a bundle's copy: e, → on the next one and e again, then z
// before Gmail has had that second e. z waited for the offer of the first, and
// the first email came back, not the last (QA 2026-12-22, Q269). And the
// second e goes to the second email, though Gmail still has the first ticked.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const errs = [];
// The z at once, and 0.2s on: with the pane still without a height the row was not known as gone, and stayed away (CI 2026-12-22).
await Promise.all([0, 200].map(async (late) => {
const page = await ctx.newPage();
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900, 'fake-split': 1, 'fake-split-read': 1, 'fake-late-out': 1700, 'fake-open-fetch': 150 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const bundle = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(name)).click(), name);
const read = () => page.evaluate(() => {
  const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop();
  const rows = [...(document.getElementById('gb-snap') ?? document).querySelectorAll('tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset) && r.style.display !== 'none');
  return { ids: rows.map(id), at: id(rows.find((r) => r.classList.contains('btb'))) };
});
const press = async (key, ms) => { await page.keyboard.press(key); await page.waitForTimeout(ms); };
await bundle('Newsletters');
await page.waitForTimeout(3800);
const { ids } = await read();
const archived = () => page.evaluate(() => data.flatMap((d, i) => (d[5] ? [String(1000 + i)] : [])));
await bundle('Work');
await page.waitForTimeout(2500);
// Gmail is told to open the second one: its e is still to come.
await page.evaluate(() => window.addEventListener('keydown', (e) => { if (!e.isTrusted && e.key === 'o') window.__opened = true; }, true));
await bundle('Newsletters');
await page.waitForSelector('#gb-snap tr.zA');
await page.waitForTimeout(800);
const { at: first } = await read();
await press('e', 100);
const { at: second } = await read();
await press('ArrowRight', 200);
await press('e', 0);
const ahead = await page.waitForFunction(() => window.__opened, null, { timeout: 4000, polling: 5 }).then(() => true, () => false);
await page.waitForTimeout(late);
await page.keyboard.press('z');
// Gmail's archive of the second, before its Undo.
const both = await page.waitForFunction((id) => data[+id - 1000][5], second, { timeout: 2500, polling: 5 }).then(() => true, () => false);
await page.waitForTimeout(6000);
const end = (await read()).ids, want = ids.filter((id) => id !== first);
const out = await archived();
console.log(JSON.stringify({ late, first, second, ahead, both, out, end: end.slice(0, 5) }));
if (!both) console.log(`FAIL Gmail never archived ${second}`);
if (!out.includes(first) || out.includes(second)) console.log(`FAIL archived in Gmail at the end: ${out}`);
if (first === second || !ahead) console.log('FAIL test setup');
if (end.includes(first)) console.log(`FAIL z brought back ${first}, archived before the last one`);
if (!end.includes(second)) console.log(`FAIL z did not bring back ${second}`);
if (JSON.stringify(end) !== JSON.stringify(want)) console.log(`FAIL the list is not as before without ${first}`);
}));
console.log('errors', JSON.stringify(errs));
process.exit(0);
