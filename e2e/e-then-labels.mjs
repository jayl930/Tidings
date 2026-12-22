// In the list, Gmail keeping the archived row (it can, until it loads the list
// again): e, then l, a name, Enter, Esc typed fast.
// - and z: the highlight is on the email back, and the panel counts it.
// - and the same l once more: the second l and its name were dropped as the first
//   picker closed, and its Enter opened an email (2026-12-22, Q259).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, act) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-label-menu': 1, 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-late-out': 600000, 'fake-label-out-ms': 900, 'fake-label-toast-ms': 250, 'fake-route-delay': 1700, 'fake-undo-offer-ms': 900, 'fake-undo-toast-late': 300 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3800);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
  const see = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset));
    const bun = [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters'));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), count: +(bun.textContent.match(/\d+/g) ?? []).pop(), open: !!document.querySelector('h2.hP')?.offsetParent };
  });
  const label = async () => {
    await page.keyboard.press('l');
    await page.waitForTimeout(20);
    await page.keyboard.type('newsl', { delay: 15 });
    await page.waitForTimeout(60);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(30);
    await page.keyboard.press('Escape');
  };
  const before = await see();
  const at = before.ids.indexOf(before.cur);
  await page.keyboard.press('e');
  await act(page, label);
  const after = await see();
  await ctx.close();
  return { before, after, at };
}
await Promise.all([
  run('z', async (page, label) => {
    await page.waitForTimeout(800);
    await label();
    await page.waitForTimeout(100);
    await page.keyboard.press('ArrowUp'); // the highlight elsewhere: z brings it to the email back
    await page.waitForTimeout(1050); // Gmail draws its list after the z, before its Undo is done
    await page.keyboard.press('z');
    await page.waitForTimeout(4500);
  }).then(({ before, after, at }) => {
    const want = before.ids[at + 1];
    console.log('z', JSON.stringify({ want, cur: after.cur, n: [before.ids.length, after.ids.length], count: [before.count, after.count] }));
    if (!after.ids.includes(want)) console.log(`FAIL z: ${want} is not back in the list`);
    if (after.cur !== want) console.log(`FAIL z: the highlight is on ${after.cur}, not on ${want}, the email back`);
    if (after.count !== before.count - 1) console.log(`FAIL z: the panel counts ${after.count}, not ${before.count - 1}`);
  }),
  run('l l', async (page, label) => {
    await page.waitForTimeout(300);
    await label();
    await page.waitForTimeout(300);
    await label();
    await page.waitForTimeout(3000);
  }).then(({ before, after, at }) => {
    const out = before.ids.slice(at, at + 3), next = before.ids[at + 3];
    console.log('l l', JSON.stringify({ out, cur: after.cur, still: out.filter((id) => after.ids.includes(id)), open: after.open }));
    for (const id of out) if (after.ids.includes(id)) console.log(`FAIL l l: ${id} is still in the list`);
    if (after.cur !== next) console.log(`FAIL l l: the highlight is on ${after.cur}, not on ${next}`);
    if (after.open) console.log('FAIL l l: an email opened');
  }),
]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
