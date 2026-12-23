// A bundle's label comes off one mail (l), then another mail is archived and
// z brings that one back. Gmail's Undo is the archive's: the label stays off.
// Taken for the label's, the panel put the label back for us alone (counts one
// too high), and an emptied bundle did not come back (live 2026-12-22, Q179:
// No label's last mail archived by its row button, z: list blank 2.6s, no
// bundle lit, Null one too many).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, { act, gap, empty }) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  if (empty) await page.addInitScript(() => localStorage.setItem('fake-no-plain', '1'));
  await page.addInitScript(() => {
    for (const [k, v] of [['fake-label-menu', '1'], ['fake-label-out-ms', '900'], ['fake-more-news', '6'], ['fake-row-buttons', '1'], ['fake-label-toast-ms', '300'], ['fake-row-button-ms', '250']]) localStorage.setItem(k, v);
  });
  const state = () => page.evaluate(() => {
    const root = document.querySelector('gmail-bundles-panel').shadowRoot;
    const of = (n) => [...root.querySelectorAll('.bun')].find((b) => b.querySelector('.name')?.textContent === n)?.textContent.replace(/\D/g, '') ?? null;
    return { on: root.querySelector('.bun.on .name')?.textContent ?? null, news: of('Newsletters'), none: of('No label'), rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && !('gbOut' in r.dataset)).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').slice(-4)).join(' ') };
  });
  const open = async (n) => {
    await page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), n);
    await page.waitForTimeout(2500);
    await page.waitForFunction(() => !document.body.classList.contains('gb-relabel-toast'), null, { timeout: 20000 });
  };
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4000);
  await open('Newsletters');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('l');
  await page.waitForTimeout(700);
  await page.keyboard.type('newsl');
  await page.waitForTimeout(250);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  if (empty) await open('No label');
  const before = await state();
  if (act === 'e') await page.keyboard.press('e');
  else {
    const at = await page.evaluate(() => { const b = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent)[0].querySelector('li.brq').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await page.mouse.click(...at);
  }
  await page.waitForTimeout(gap);
  const gone = await state();
  await page.keyboard.press('z');
  await page.waitForTimeout(4000);
  const back = await state();
  console.log(name, JSON.stringify({ before, gone, back }));
  if (empty && before.rows.split(' ').length !== 1) console.log(`FAIL ${name}: test did not reach the case (No label should hold one mail)`);
  if (!empty && before.none !== '2') console.log(`FAIL ${name}: the email without its label is not in No label (${before.none}, not 2)`);
  if (JSON.stringify(back) !== JSON.stringify(before)) console.log(`FAIL ${name}: z should bring back what was there`);
  await ctx.close();
}
await Promise.all([
  run('row button, z soon', { act: 'button', gap: 350 }),
  run('e, z soon', { act: 'e', gap: 200 }),
  run('row button, z later', { act: 'button', gap: 1600 }),
]);
await run('last mail in No label by its row button', { act: 'button', gap: 1600, empty: true });
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
