// l, a quick Esc, l again: the row was unticked before Gmail got to the first
// l, so its menu never came, and the second l waited out the whole 1.5s for it
// (live 2026-12-22: the picker 1.2s late, 3 of 3, Q267). And one that does
// come late is not left on screen, nor taken for the next email's.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage(), errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
const set = (o) => page.evaluate((o) => { for (const [k, v] of Object.entries(o)) v === null ? localStorage.removeItem(k) : localStorage.setItem(k, String(v)); }, o);
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await set({ 'fake-keep-place': 1, 'fake-more-news': 30, 'fake-label-menu': 1, 'fake-label-menu-delay': 250, 'fake-label-menu-ticked': 1 });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
const press = async (key, ms) => { await page.keyboard.press(key); await page.waitForTimeout(ms); };
// The picker up, and its labels in (Gmail's own, not the ones as last read).
const state = () => page.evaluate(() => {
  const root = [...document.querySelectorAll('*')].map((h) => h.shadowRoot).find((s) => s?.querySelector('[role=dialog] input, .lp input'));
  const box = [...document.querySelectorAll('body > div[role=menu].J-M')].filter((m) => m.offsetParent !== null || m.getBoundingClientRect().height);
  return { up: document.body.classList.contains('gb-lp') && !!root, menus: box.length, ticked: document.querySelectorAll('#tb tr.zA [role=checkbox][aria-checked=true]').length };
});
const upAfter = async (max) => { const t = Date.now(); while (Date.now() - t < max) { if ((await state()).up) return Date.now() - t; await page.waitForTimeout(15); } return null; };
for (const [what, late, esc, down] of [['menu never comes', 1, 80, false], ['menu never comes, Esc later', 1, 180, false], ['menu comes late', null, 80, false], ['menu comes late, next email', null, 80, true]]) {
  await set({ 'fake-label-menu-ticked': late });
  await press('ArrowDown', 500);
  await press('l', esc);
  await press('Escape', 150);
  if (down) await press('ArrowDown', 100);
  await page.waitForTimeout(150);
  await page.keyboard.press('l');
  const ms = await upAfter(3000);
  await page.waitForTimeout(1200);
  const open = await state();
  await press('Escape', 900);
  const end = await state();
  console.log(what, '| picker after', ms, 'ms | open', JSON.stringify(open), '| closed', JSON.stringify(end));
  if (ms === null || ms > 350) console.log(`FAIL ${what}: the picker came ${ms} ms after the second l`);
  if (!open.up || open.ticked !== 1) console.log(`FAIL ${what}: the picker did not stay on one email`);
  if (end.up || end.menus || end.ticked) console.log(`FAIL ${what}: something left behind after Esc`);
}
// Esc 80ms after l and l again 40ms later, Gmail holding the page up over our l: both came before the picker's box was
// drawn and were kept for it, Esc closed it and the l went with it (6 of 8 live 2026-12-22, Q275).
await set({ 'fake-label-menu-ticked': 1, 'fake-label-menu-delay': 60 });
await page.evaluate(() => addEventListener('keydown', (e) => { if (!e.isTrusted && e.key === 'l') for (const end = performance.now() + 120; performance.now() < end;); }));
for (let i = 0; i < 3; i++) {
  const keys = [page.keyboard.press('l')];
  await new Promise((r) => setTimeout(r, 80));
  keys.push(page.keyboard.press('Escape'));
  await new Promise((r) => setTimeout(r, 40));
  keys.push(page.keyboard.press('l'));
  await Promise.all(keys);
  await page.waitForTimeout(1200);
  const open = await state();
  await press('Escape', 900);
  const end = await state();
  console.log('page held up | open', JSON.stringify(open), '| closed', JSON.stringify(end));
  if (!open.up) console.log('FAIL page held up: the second l was lost');
  if (end.up || end.menus || end.ticked) console.log('FAIL page held up: something left behind after Esc');
}
console.log('errors', JSON.stringify(errs));
process.exit(0);
