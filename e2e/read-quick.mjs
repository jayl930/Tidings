// Right split, an email open, quick ↓ ↓ ↓ (or a held ↓): no motion, Gmail
// swaps the emails itself. When the keys stop, Gmail empties the pane before
// the last email shows: live 110-170ms of white pane (QA 2026-12-18, Q23).
// The email on screen must stay until the next one is in, then go.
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-j-held', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const names = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
const shown = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3 h2.hP')].find(h => h.getBoundingClientRect().width > 0)?.textContent ?? null);
// Per painted frame: e = an email in the pane, c = our still copy over an empty pane, _ = empty pane.
const sample = () => page.evaluate(() => {
  window.__f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  let n = 0;
  const ro = new ResizeObserver(() => {
    const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.getBoundingClientRect().width > 0);
    const h = pane?.querySelector('h2.hP');
    const c = document.getElementById('gb-pane-freeze');
    window.__f.push(!pane ? 'n' : c ? 'c' : h ? 'e' : '_');
  });
  ro.observe(probe);
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (n < 70) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); } };
  requestAnimationFrame(loop);
});

await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
const name = await names();
if ((await shown()) !== name[0]) console.log('FAIL → did not open the first email');

let bad = 0;
for (const [key, want] of [['ArrowDown', 3], ['ArrowUp', 1]]) {
  await page.waitForTimeout(600);
  await sample();
  for (let i = 0; i < 2 + (key === 'ArrowDown' ? 1 : 0); i++) { await page.keyboard.press(key); await page.waitForTimeout(40); }
  await page.waitForTimeout(1300);
  const f = await page.evaluate(() => window.__f.join(''));
  const now = await shown();
  const cover = await page.evaluate(() => !!document.getElementById('gb-pane-freeze'));
  console.log(`${key} quick: frames ${f.replace(/(.)\1+/g, (m, c) => c + m.length)} shown ${now}`);
  const blank = (f.match(/_/g) ?? []).length;
  if (blank) { bad++; console.log(`FAIL the pane showed no email for ${blank} frames after quick ${key}`); }
  if (f.includes('n')) console.log('FAIL the pane went away');
  if (now !== name[want]) console.log(`FAIL quick ${key} should end on`, name[want], 'shows', now);
  if (cover) console.log('FAIL the still copy stayed after the email came');
  if (!f.endsWith('e')) console.log('FAIL the pane did not end on the real email');
}
// A single ↓ after that still runs its motion: the next email rises in over the
// real pane. A still copy may stand only while the first one fades out (Gmail
// can empty the pane before that, read-next-fast); it is gone once the next is in.
await page.waitForTimeout(600);
await sample();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(1300);
const f = await page.evaluate(() => window.__f.join(''));
console.log('single ↓ frames', f.replace(/(.)\1+/g, (m, c) => c + m.length));
if (/c_*e+.*c/.test(f) || !/e{8,}$/.test(f)) console.log('FAIL a single ↓ put the still copy over the next email rising in');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
