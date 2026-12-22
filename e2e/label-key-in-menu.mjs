// l, name, Enter, Esc, then → (or e, ↓) while Gmail's own label menu, kept out
// of sight, still has the focus in its box: the key went nowhere, 1 round in 6
// live (2026-12-22, Q251). It waits for the menu to go and then acts.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(key) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(key + ': ' + e));
  await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-read': 1, 'fake-label-menu': 1, 'fake-keep-place': 1, 'fake-more-news': 5 })) localStorage.setItem(k, String(v)); });
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  const look = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), read: [...document.querySelectorAll('h2.hP')].find((h) => h.offsetParent)?.dataset.threadPermId?.split(':').pop() ?? null };
  });
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  const was = await look();
  await page.keyboard.press('l');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  // Gmail's menu comes up late, out of sight, and takes the focus.
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.className = 'J-M';
    m.setAttribute('role', 'menu');
    m.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
    m.innerHTML = '<input>';
    document.body.append(m);
    m.firstChild.focus();
  });
  await page.keyboard.press(key);
  await page.waitForTimeout(1500);
  const now = await look(), at = was.ids.indexOf(was.cur);
  console.log(key, JSON.stringify({ was: was.cur, ...now }));
  if (key === 'ArrowRight' && now.read !== was.cur) console.log(`FAIL →: open is ${now.read}, not ${was.cur}`);
  if (key === 'e' && (now.ids.includes(was.cur) || now.ids.length !== was.ids.length - 1)) console.log(`FAIL e: ${was.cur} was not archived`);
  if (key === 'ArrowDown' && now.cur !== was.ids[at + 1]) console.log(`FAIL ↓: the cursor is on ${now.cur}, not ${was.ids[at + 1]}`);
  await ctx.close();
}
await Promise.all(['ArrowRight', 'e', 'ArrowDown'].map(run));
console.log('errors', JSON.stringify(errs));
process.exit(0);
