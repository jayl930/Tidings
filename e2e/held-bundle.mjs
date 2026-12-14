// e in the panel on a bundle's snapshot means the bundle the user sees, not the one
// Gmail's address is still on. A bundle clicked while Gmail loads another
// shows at once and waits its turn (rapid-clicks): Shift+E there named and
// cleared the bundle Gmail was loading, then gave up when the clicked one came
// (QA 2026-12-13). Also right after a navigation, before our next frame read
// the new address, the key went to the bundle before.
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
await page.waitForTimeout(2000);
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes(name)).click(), name);
const archived = () => page.evaluate(() => data.filter((d) => d[5]).map((d) => d[1]));
const note = () => page.evaluate(() => [...document.querySelectorAll('#gb-arch-note')].pop()?.textContent ?? '');
// Visit each bundle once so each has a snapshot.
for (const n of ['Newsletters', 'Work', 'Receipts']) { await click(n); await page.waitForTimeout(3800); }

// 1. Click Work (Gmail starts loading it), then Newsletters before Work is in: Newsletters shows and waits.
await page.evaluate(() => localStorage.setItem('fake-route-delay', '1200'));
await click('Work');
await page.waitForTimeout(80);
await click('Newsletters');
await page.waitForTimeout(80);
const shown = await page.evaluate(() => ({
  hash: decodeURIComponent(location.hash),
  header: document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1')?.textContent?.trim() ?? '',
  snap: [...document.querySelectorAll('#gb-snap tr.zA')].map((r) => r.querySelector('.bog')?.textContent),
}));
console.log('on screen while Gmail loads Work', JSON.stringify(shown));
if (shown.header !== 'Newsletters') console.log('SETUP the clicked bundle did not show while Gmail loaded the other');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('e');
await page.waitForTimeout(40);
const n1 = await note();
console.log('note 40ms after the key', JSON.stringify(n1));
if (!n1.includes('Newsletters')) console.log('FAIL the note named another bundle than the one on screen');
await page.waitForTimeout(4500);
const a1 = await archived();
console.log('archived', JSON.stringify(a1));
if (!a1.includes('AI chips') || !a1.includes('Browsers')) console.log('FAIL e did not archive the bundle on screen');
if (a1.includes('Roadmap')) console.log('FAIL e archived the bundle Gmail was loading');

console.log('errors', JSON.stringify(errs));
await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
await ctx.close();
