// e and x (or s) right after it: Gmail's cursor is still on the archived row for
// ~0.2s, and that one was ticked or starred instead of the next (2026-12-22,
// Q253). They wait for the cursor as e, l and → do, and keep their order.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const errs = [];
async function run(name, keys, gap, split = false) {
  const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
  closeWelcome(ctx);
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e));
  // The archived row stays in Gmail's list till it is loaded again, as live with an email open: no redraw takes the ticks off.
  await page.addInitScript((on) => { for (const [k, v] of Object.entries({ ...(on ? { 'fake-split': 1, 'fake-split-read': 1 } : {}), 'fake-keep-place': 1, 'fake-more-news': 5, 'fake-late-out': 60000 })) localStorage.setItem(k, String(v)); }, split);
  // What Gmail gets, and on which row.
  await page.addInitScript(() => addEventListener('keydown', (e) => {
    if (e.isTrusted && e.defaultPrevented) return;
    if (!['x', 's'].includes(e.key)) return;
    const r = document.querySelector('div[role=main]:not(#gb-snap) tr.zA.btb');
    (window.__marks ??= []).push(e.key + (r?.querySelector('[data-thread-id]')?.getAttribute('data-thread-id').split(':').pop() ?? '-') + (r && 'gbOut' in r.dataset ? ' leaving' : ''));
  }));
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes('Newsletters')).click());
  await page.waitForTimeout(2500);
  const ids = () => page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter((r) => r.offsetParent && r.style.display !== 'none' && !('gbOut' in r.dataset)).map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').split(':').pop()));
  const was = await ids();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(gap); }
  await page.waitForTimeout(1500);
  const now = await ids(), marks = await page.evaluate(() => window.__marks ?? []);
  console.log(name, JSON.stringify({ was, now, marks }));
  await ctx.close();
  return { was, now, marks };
}
const [s, two] = await Promise.all([run('e s', ['e', 's'], 50), run('e x ↓ x e', ['e', 'x', 'ArrowDown', 'x', 'e'], 60)]);
const star = s.marks.filter((m) => m[0] === 's');
if (star.length !== 1 || star[0] !== 's' + s.was[2]) console.log(`FAIL e s: the star went to ${star}, not ${s.was[2]}`);
const left = two.was.filter((x) => !two.now.includes(x));
if (left.join() !== two.was.slice(1, 4).join()) console.log(`FAIL e x ↓ x e: ${left} left the list, not ${two.was.slice(1, 4)}`);
console.log('errors', JSON.stringify(errs));
process.exit(0);
