// e, e, then z, all quick: Gmail's Undo is about the second email. Gmail draws
// both e's in one go, and both were taken as undone: the first email was looked
// for, stood in the bundle for a second and went again, and the highlight was
// left on another row (live 2026-12-22, Q202).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
// Gmail's j moves the focus along with its cursor.
const ext = process.argv[2], move = "rows[i+1].classList.add('btb');", fixture = fs.readFileSync(process.argv[3], 'utf8').replace(move, move + 'rows[i+1].tabIndex=-1;rows[i+1].focus();');
if (!fixture.includes('rows[i+1].focus()')) console.log('FAIL the fake changed: its j does not move the focus');
const errs = [];
async function run(name, lateOut) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  await page.addInitScript((lateOut) => { for (const [k, v] of Object.entries({ 'fake-more-news': 2, 'fake-route-delay': 2000, 'fake-route-hold': 300, 'fake-undo-offer-ms': 1000, 'fake-late-out': lateOut })) localStorage.setItem(k, String(v)); }, lateOut);
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(6000);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(4000);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const ids = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getBoundingClientRect().height > 0).map((r) => [r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop(), r.classList.contains('btb')]));
  const at = ids.findIndex((r) => r[1]), first = ids[at][0], second = ids[at + 1][0];
  await page.keyboard.press('e');
  await page.waitForTimeout(300);
  await page.keyboard.press('e');
  await page.waitForTimeout(500);
  // From z on: is the first email ever on screen again?
  await page.evaluate((first) => {
    window.__seen = [];
    const t0 = performance.now();
    const step = () => {
      const rows = [...(document.getElementById('gb-snap') ?? document.querySelector('div[role=main]')).querySelectorAll('tr.zA')];
      const r = rows.find((x) => x.querySelector('[data-thread-id]').getAttribute('data-thread-id').endsWith(':' + first));
      if (r && r.getBoundingClientRect().height > 0 && +getComputedStyle(r).opacity > 0.5 && performance.now() - t0 > 400) window.__seen.push(Math.round(performance.now() - t0));
      requestAnimationFrame(step);
    };
    step();
  }, first);
  await page.keyboard.press('z');
  await page.waitForTimeout(9000);
  const got = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.getBoundingClientRect().height > 0);
    const id = (r) => r?.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop() ?? null;
    return { rows: rows.map(id), on: id(rows.find((r) => r.classList.contains('btb'))), seen: window.__seen.length, from: window.__seen[0] ?? null };
  });
  console.log(name, JSON.stringify({ first, second, ...got }));
  if (!got.rows.includes(second) || got.rows.includes(first)) console.log(`FAIL ${name}: not the second email came back, and it alone`);
  if (got.seen) console.log(`FAIL ${name}: the first email showed again for ${got.seen} frames, ${got.from}ms after z`);
  if (got.on !== second) console.log(`FAIL ${name}: the highlight is not on the email that came back`);
  await ctx.close();
}
await Promise.all([run('both gone at once', 1400), run('gone later', 2600)]);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
process.exit(0);
