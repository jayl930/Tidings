// Right split, in a bundle, an email open: e, d, m, !, [ or ]. Gmail takes the email out and goes on to the next one by
// itself, 140-200ms after it got the key (live 2026-12-24). Our code also sent it a j once the row had faded
// (0.17s), "to move its cursor on", whenever the cursor was still on that row: at about the same moment. A j Gmail
// acted on after its own step went one email further: the pane showed the email TWO below, the one right below was
// skipped, and the one that came up was marked read unseen (live: 1 of 2 and 1 of 6 archives after a label; the j
// went out on a plain e too). Nothing but Gmail's own step may move it.
// The stand-in page's Gmail takes its own step and acts on a j as late as each run says. "slow" has the order of
// things that skipped an email, with room for a slow test machine.
// node e2e/e-open-slow.mjs <extension dir> <fixture.html>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [], fails = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
// step: Gmail's own step to the next email, ms after it got the key. j: a j is acted on that many ms after it was sent.
const QUICK = { step: 60, j: 0 }, LIVE = { step: 180, j: 40 }, SLOW = { step: 260, j: 200 };
for (const [key, how, gmail] of [['e', 'quick', QUICK], ['e', 'as live', LIVE], ['e', 'slow', SLOW], ['d', 'slow', SLOW], ['m', 'slow', SLOW], ['!', 'slow', SLOW], ['[', 'slow', SLOW], [']', 'slow', SLOW]]) {
  await page.evaluate(({ step, j }) => {
    for (const [k, v] of Object.entries({ 'fake-split': 1, 'fake-split-late': 1, 'fake-more-news': 4, 'fake-split-step-ms': step, 'fake-j-ms': j })) v ? localStorage.setItem(k, String(v)) : localStorage.removeItem(k);
  }, gmail);
  await page.reload();
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(3500);
  // The third row: two rows above it, and two or more below.
  const names = await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[2].classList.add('btb'); rows[2].focus(); return rows.map(r => r.querySelector('[name]').getAttribute('name')); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  const before = await page.evaluate(() => ({ gone: data.filter(d => d[5]).length, jk: window.__jkSent || 0 }));
  await page.keyboard.press(key);
  await page.waitForTimeout(gmail.step + gmail.j + 2400);
  const end = await page.evaluate(() => ({
    shown: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null,
    gone: data.filter(d => d[5]).map(d => d[0]),
    // How many times Gmail was sent on to another email with one in its pane (a j or a k).
    jk: window.__jkSent || 0,
    // (The stand-in page marks its first row too when it draws its list again: the rows that carry the cursor's class.)
    cursor: [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA.btb')].filter(r => r.offsetParent).map(r => r.querySelector('[name]').getAttribute('name')),
  }));
  const open = names[2], want = key === ']' ? names[1] : names[3];
  const name = `${key}, Gmail ${how}`;
  console.log(name, '| open', open, '→ shows', end.shown, '| cursor on', JSON.stringify(end.cursor), '| archived', JSON.stringify(end.gone), '| sent on', end.jk - before.jk, 'time(s)');
  if (end.shown !== want) fails.push(`${name}: the pane shows ${end.shown}, not ${want}`);
  if (!end.cursor.includes(want)) fails.push(`${name}: Gmail's cursor is on ${JSON.stringify(end.cursor)}, not on ${want}`);
  if (end.gone.length !== before.gone + 1 || !end.gone.includes(open)) fails.push(`${name}: archived ${JSON.stringify(end.gone)}, not ${open} alone`);
  if (end.jk !== before.jk) fails.push(`${name}: Gmail was sent on to another email ${end.jk - before.jk} time(s), which it does by itself`);
}
if (errs.length) fails.push(...errs);
console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
await ctx.close(); process.exit(fails.length ? 1 : 0);
