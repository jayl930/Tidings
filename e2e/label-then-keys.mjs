// l, a label's name, Enter, Esc typed at once, on a bundle just opened, and an e after it: the label goes on once,
// the e takes the email seen under the cursor and nothing else (QA 2026-12-23, Q319-Q332). Before: the e's in the
// label's name archived emails during a label fill, the email just labelled in No label was archived with the
// next one, and the e was lost while the picker still waited for Gmail's labels.
// node e2e/label-then-keys.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [extDir, fixturePath] = process.argv.slice(2);
const fixture = fs.readFileSync(fixturePath, 'utf8');
const errs = [], fails = [];
async function run(name, bundle, wait, steps, want, labelled, fake = {}, maybe = []) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(`${name}: ${e}`));
  await page.addInitScript((fake) => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-keep-place': 1, 'fake-more-news': 1, 'fake-label-menu': 1, 'fake-label-menu-delay': 60, 'fake-label-work-ms': 150, 'fake-label-toast-ms': 250, 'fake-nav-closes': 70, 'fake-route-delay': 900, 'fake-undo-offer-ms': 300, ...fake })) localStorage.setItem(k, String(v));
  }, fake);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4200);
  const pick = (b) => page.locator('gmail-bundles-panel .bun', { hasText: b }).first().click();
  await pick(bundle);
  await page.waitForTimeout(wait);
  for (const [key, ms] of steps) {
    if (key === 'label') {
      await page.keyboard.press('l');
      await page.waitForTimeout(60);
      await page.keyboard.type('Receipts', { delay: 15 });
      await page.waitForTimeout(120);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(60);
      await page.keyboard.press('Escape');
    } else if (key.length > 1 && !key.startsWith('Arrow')) await pick(key);
    else await page.keyboard.press(key);
    await page.waitForTimeout(ms);
  }
  await page.waitForTimeout(5000);
  const end = await page.evaluate(() => ({
    gone: data.map((d, i) => (d[5] ? 1000 + i : 0)).filter(Boolean),
    rows: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getClientRects().length).length > 0,
    labelled: data.map((d, i) => (d[2].includes('Receipts') ? 1000 + i : 0)).filter(Boolean),
    lit: !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun.on'),
    // How many times Gmail was sent on to the next email with one in its pane (its j / k).
    next: window.__jk || 0,
  }));
  console.log(name, JSON.stringify(end));
  if (JSON.stringify(end.gone) !== JSON.stringify(want)) fails.push(`${name}: archived ${end.gone}, not ${want}`);
  if (!end.rows || !end.lit) fails.push(`${name}: left on an empty list`);
  // The e waits for the label, and Gmail goes on to the next email by itself once it has it. Sent on before that
  // (a j while the label went on), Gmail went as soon as the label was on, and the e met an empty pane or the
  // next email: the archive was lost in about half the runs (CI 2026-12-24).
  if (name.startsWith('reading, e') && end.next) fails.push(`${name}: Gmail was sent on to the next email before it had the e (${end.next})`);
  const others = end.labelled.filter((id) => id !== labelled && ![1002, 1004, 1005].includes(id) && !want.includes(id) && !maybe.includes(id));
  if (others.length) fails.push(`${name}: the label went on ${others}`);
  if (!end.labelled.includes(labelled)) fails.push(`${name}: ${labelled} has no Receipts label`);
  await ctx.close();
}
await Promise.all([
  run('then e on the next one', 'No label', 4500, [['label', 1500], ['e', 300]], [1005], 1002),
  run('e, a label, e on a bundle just opened', 'Work', 80, [['e', 700], ['label', 700], ['e', 1500]], [1002, 1003], 1003),
  // Gmail drew its list again for that e with its label menu open: the tick was gone, the label went on nothing (Q328).
  ...[150, 250].map((ms) => run(`the same, Gmail's label menu ${ms}ms late`, 'Work', 80, [['e', 700], ['label', 700], ['e', 1500]], [1002, 1003], 1003, { 'fake-route-delay': 900, 'fake-undo-offer-ms': 300, 'fake-label-menu-delay': ms })),
  run('in a label fill', 'No label', 2300, [['label', 300]], [], 1002),
  run('on a bundle just opened', 'Work', 150, [['label', 1500]], [], 1002),
  // The row left before its label was on in Gmail, and the label was lost (Q325).
  run('e while the label goes on', 'Newsletters', 3500, [['label', 80], ['e', 1500]], [1000], 1000, { 'fake-label-work-ms': 700 }),
  // The next l while that label still goes on: it was lost, and the e's of the name typed after it archived emails (Q329).
  ...[60, 80].map((ms) => run(`the next one labelled ${ms}ms later, in a label fill`, 'No label', 2300, [['label', ms], ['label', 3500]], [], 1005, { 'fake-route-delay': 900, 'fake-label-work-ms': 600 })),
  run('the next one labelled at once', 'No label', 3500, [['label', 700], ['label', 750], ['Newsletters', 300], ['e', 3500]], [1000], 1005, { 'fake-route-delay': 900, 'fake-label-work-ms': 600 }),
  // Two ticked: both go (Q327).
  run('two ticked, e while the label goes on', 'Newsletters', 3500, [['x', 200], ['ArrowDown', 200], ['x', 200], ['label', 60], ['e', 2500]], [1000, 1001], 1000, { 'fake-label-work-ms': 600 }),
  // While reading: the label went on the next email, or nowhere (Q326).
  run('reading, e while the label goes on', 'Newsletters', 3500, [['ArrowRight', 1500], ['label', 60], ['e', 1500]], [1000], 1000, { 'fake-label-work-ms': 700 }),
  // Gmail's menu is gone, its label comes only later, its menu once more meanwhile: the e or the next label was lost (Q330).
  ...[400, 700].flatMap((ms) => {
    const late = { 'fake-label-work-ms': '', 'fake-label-late-ms': ms };
    return [
      run(`e before Gmail shows the label, ${ms}ms`, 'Newsletters', 3500, [['label', 150], ['e', 2500]], [1000], 1000, late),
      run(`two labelled in a row, Gmail ${ms}ms late`, 'No label', 3500, [['label', 600], ['label', 3000]], [], 1005, late),
    ];
  }),
  // Two labels typed before the first one's picker could show: the e's of the second name archived emails (Q332).
  // (On and off again, on 1001: how far that got is not the point here.)
  run('two labels ahead of the list', 'No label', 3500, [['label', 700], ['label', 750], ['Newsletters', 300], ['e', 300], ['label', 100], ['label', 3500]], [1000], 1005, { 'fake-label-work-ms': 600 }, [1001]),
  run('reading, ← while the label goes on', 'Newsletters', 3500, [['ArrowRight', 1500], ['label', 60], ['ArrowLeft', 1500]], [], 1000, { 'fake-label-work-ms': 700 }),
]);
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
process.exit(fails.length ? 1 : 0);
