// The keyboard sheet from the panel's ··· menu (QA 2026-12-18, Q25): at the
// panel's usual width every name stood one word a line beside the widest keys,
// and Esc did nothing (focus was back on Gmail's list). Names get the row's
// room; Esc or a click outside closes the sheet wherever focus is.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
const panel = page.locator('gmail-bundles-panel');
const open = async () => {
  await panel.locator('button.dots').click();
  await page.waitForTimeout(250);
  await panel.locator('.menu button.mi', { hasText: 'Keyboard shortcuts' }).click();
  await page.waitForTimeout(400);
};
const up = () => page.evaluate(() => !!document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.sheet'));

await open();
if (!(await up())) console.log('FAIL the sheet did not open from the menu');
const rows = await page.evaluate(() => {
  const s = document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.sheet');
  return { w: Math.round(s.getBoundingClientRect().width), dt: [...s.querySelectorAll('dt')].map((d) => ({ t: d.textContent, w: Math.round(d.getBoundingClientRect().width), h: Math.round(d.getBoundingClientRect().height) })) };
});
console.log('sheet', rows.w, JSON.stringify(rows.dt.map((d) => `${d.t}:${d.w}x${d.h}`)));
// A name as wide as its words allow: one with a single key gets more than half the sheet.
const one = rows.dt.find((d) => d.t === 'Archive the row under the cursor');
if (!one || one.w < rows.w * 0.5) console.log('FAIL a name next to one key is squeezed', JSON.stringify(one));
if (rows.dt.some((d) => d.h > 40)) console.log('FAIL a name runs over more than two lines', JSON.stringify(rows.dt.filter((d) => d.h > 40)));
// Next to wide keys (Space ⇧Space) the name keeps its line and the keys go under it.
const wide = rows.dt.find((d) => d.t === 'Scroll the open email');
if (!wide || wide.h > 20) console.log('FAIL the name beside Space ⇧Space wraps', JSON.stringify(wide));

const focus = await page.evaluate(() => document.activeElement?.tagName);
console.log('focus after the menu', focus);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
if (await up()) console.log('FAIL Esc did not close the sheet');

await open();
await page.mouse.click(900, 400);
await page.waitForTimeout(300);
if (await up()) console.log('FAIL a click outside did not close the sheet');

// ? in the panel still opens and closes it.
await page.evaluate(() => document.querySelector('gmail-bundles-panel').shadowRoot.querySelector('.bun').click());
await page.waitForTimeout(800);
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.press('?');
await page.waitForTimeout(300);
const byKey = await up();
await page.keyboard.press('?');
await page.waitForTimeout(300);
console.log('? opens', byKey, 'then closes', !(await up()));
if (!byKey) console.log('FAIL ? in the panel did not open the sheet');
if (await up()) console.log('FAIL ? did not close the sheet');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
