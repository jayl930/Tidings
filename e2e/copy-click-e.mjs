// Right split: a bundle shown as its copy while Gmail searches, an email clicked
// there and e at once. It is archived, and reading goes on with the next one, as
// after any e on an open email; the pane stayed empty (2026-12-22, Q249).
// The bundle before it still has its label fill at work here: the click did nothing
// then, and the e archived the email the cursor was on (Q250).
// z after it: the next email opened just after Gmail offered its Undo, and that
// took the offer away (live, 4 of 4, Q268).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, split) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript((on) => { for (const [k, v] of Object.entries({ ...(on ? { 'fake-split': 1, 'fake-split-read': 1 } : {}), 'fake-keep-place': 1, 'fake-more-news': 5, 'fake-late-out': 1700, 'fake-undo-offer-ms': 130, 'fake-open-ends-undo': 1 })) localStorage.setItem(k, String(v)); }, split);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const bundle = (t) => page.evaluate((t) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(t)).click(), t);
  const look = () => page.evaluate(() => {
    const id = (r) => r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? null;
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset));
    return { ids: rows.map(id), cur: id(rows.find((r) => r.classList.contains('btb'))), read: [...document.querySelectorAll('h2.hP')].find((h) => h.offsetParent)?.dataset.threadPermId?.split(':').pop() ?? null };
  });
  await bundle('Newsletters');
  await page.waitForTimeout(2500);
  const { ids } = await look();
  // Gmail keeps the split of a list drawn before, hidden, ahead of the one on screen (live, Q278: that one was clipped).
  if (split) await page.evaluate(() => { const old = document.createElement('div'); old.style.display = 'none'; old.innerHTML = '<div class="Nr"><div class="Nu tf"></div><div class="Nu S3"></div></div>'; document.body.prepend(old); });
  await bundle('Work');
  await page.waitForTimeout(2500);
  await bundle('Newsletters');
  await page.waitForSelector('#gb-snap tr.zA');
  await page.waitForTimeout(200);
  const at = await page.evaluate((id) => { const b = [...document.querySelectorAll('#gb-snap tr.zA')].find((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + id)).querySelector('.bog, .y6').getBoundingClientRect(); return [b.left + 20, b.top + b.height / 2]; }, ids[2]);
  await page.mouse.click(...at);
  await page.waitForTimeout(80);
  const copy = await page.evaluate(() => !!document.getElementById('gb-snap'));
  // Every email seen in the pane from the e on.
  await page.evaluate(() => {
    window.__seen = [];
    const f = () => {
      const h = [...document.querySelectorAll('h2.hP')].find((h) => { const b = h.getBoundingClientRect(); return h.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && h.contains(document.elementFromPoint(b.left + 5, b.top + b.height / 2)); });
      const id = h?.dataset.threadPermId?.split(':').pop() ?? null;
      if (window.__seen.at(-1) !== id) window.__seen.push(id);
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(3000);
  const now = await look();
  console.log(name, JSON.stringify({ copy, click: ids[2], want: ids[3], ...now }));
  if (!copy) console.log(`FAIL ${name}: the copy was gone before the e`);
  if (now.ids.includes(ids[2]) || now.ids.length !== ids.length - 1) console.log(`FAIL ${name}: not just ${ids[2]} left the list`);
  if (split && now.read !== ids[3]) console.log(`FAIL ${name}: open is ${now.read}, not the next one ${ids[3]}`);
  if (!split && now.read) console.log(`FAIL ${name}: ${now.read} opened over the list`);
  const seen = await page.evaluate(() => window.__seen);
  if (split && seen.includes(ids[2])) console.log(`FAIL ${name}: the archived email came up in the pane, ${seen}`);
  await page.keyboard.press('z');
  await page.waitForTimeout(4500);
  const back = await look();
  console.log(name, 'z', JSON.stringify({ seen, ...back }));
  if (JSON.stringify(back.ids) !== JSON.stringify(ids)) console.log(`FAIL ${name}: z did not bring ${ids[2]} back`);
  if (back.cur !== ids[2]) console.log(`FAIL ${name}: after z the cursor is on ${back.cur}`);
  await ctx.close();
}
await Promise.all([run('split', true), run('no split', false)]);
console.log('errors', JSON.stringify(errs));
process.exit(0);
