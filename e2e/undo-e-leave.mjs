// z right after e (the row is back at once, Gmail's own Undo still to come),
// another e on that copy and another bundle straight away: Gmail was sent to
// that bundle at once and never had the second e. The email the user saw go
// was in the list again the next time (QA 2026-12-22, Q265).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900 })) localStorage.setItem(k, String(v)); });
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
for (const [what, keys] of [['the same email', []], ['the next one', ['ArrowDown']]]) {
  for (let i = 0; i < 3; i++) await press('ArrowDown', 200);
  const { ids, at: first } = await read();
  await press('e', 250);
  await press('z', 200);
  for (const k of keys) await press(k, 100);
  const { at: second } = await read();
  if (second !== (keys.length ? ids[ids.indexOf(first) + 1] : first)) console.log(`FAIL test setup, ${what}: the cursor is on ${second}`);
  await press('e', 200);
  await bundle('Work');
  await page.waitForTimeout(4500);
  await bundle('Newsletters');
  await page.waitForTimeout(4000);
  const end = (await read()).ids;
  const want = ids.filter((id) => id !== second);
  console.log(what, first, second, 'rows', ids.length, end.length);
  if (end.includes(second)) console.log(`FAIL ${what}: archived, and back in the list`);
  if (JSON.stringify(end) !== JSON.stringify(want)) console.log(`FAIL ${what}: missing ${want.filter((x) => !end.includes(x))}, too many ${end.filter((x) => !want.includes(x))}`);
}
console.log('errors', JSON.stringify(errs));
process.exit(0);
