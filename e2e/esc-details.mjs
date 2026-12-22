// An email open, its sender details out ("to me", a plain div.ajA with no
// role): Esc closes that box and the email stays, as in Gmail; ours closed
// the whole email (live 2026-12-22, Q163). The next Esc closes the email.
// In the right split and with no split.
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
const state = () => page.evaluate(() => ({ email: [...document.querySelectorAll('h2.hP')].some(h => h.offsetParent), box: [...document.querySelectorAll('.ajA')].some(b => b.offsetParent) }));
for (const split of [true, false]) {
  const what = split ? 'right split' : 'no split';
  await page.evaluate((s) => { if (s) return localStorage.setItem('fake-split', '1'); localStorage.removeItem('fake-split'); localStorage.setItem('fake-full-open', '1'); }, split);
  await page.reload();
  await page.waitForTimeout(4000);
  await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
  await page.waitForTimeout(3000);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const h = [...document.querySelectorAll('h2.hP')].find(x => x.offsetParent);
    const b = document.createElement('div');
    b.className = 'ajA SK';
    b.style.cssText = 'position:absolute;width:200px;height:80px;background:#fff';
    b.innerHTML = '<div class="ajB gt" tabindex="-1">from: someone</div>';
    h.parentElement.append(b);
    b.firstChild.focus();
    // As Gmail: its own Esc takes the box away, before a listener on the window's way back.
    b.addEventListener('keydown', e => { if (e.key === 'Escape') b.remove(); });
  });
  const s0 = await state();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  const s1 = await state();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  const s2 = await state();
  console.log(what, 'before', JSON.stringify(s0), '| Esc', JSON.stringify(s1), '| Esc again', JSON.stringify(s2));
  if (!s0.email || !s0.box) console.log(`FAIL ${what}: no open email with its details out, nothing is tested`);
  if (!s1.email) console.log(`FAIL ${what}: Esc on the details box closed the email`);
  if (s1.box) console.log(`FAIL ${what}: the details box stayed`);
  if (s2.email) console.log(`FAIL ${what}: the next Esc did not close the email`);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
