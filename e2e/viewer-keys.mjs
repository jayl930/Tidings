// Right split, an email open, Gmail's attachment viewer up (a full-window [role=dialog].aLF-aPX,
// ?projector=1 in the hash): Gmail's own split list took ↓ / j there and opened the next email behind
// the viewer, marking it read (live 2026-12-19). Keys belong to the viewer while it is up.
// Live, Gmail's list hears ↓ ↑ as they bubble up from the viewer (modelled below on document, bubbling),
// and j k on window, capturing (the fake's j handler is on document, capturing).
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
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);


const shown = () => page.evaluate(() => document.querySelector('div[role=main] .Nu.S3 h2.hP')?.textContent ?? null);
const names = await page.evaluate(() => [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent); rows.forEach((r) => r.classList.remove('btb')); rows[1].classList.add('btb'); });
await page.locator('div[role=main] tr.zA.btb').click();
await page.waitForTimeout(900);
console.log('names', names.slice(0, 4).join(','));
if ((await shown()) !== names[1]) console.log('FAIL setup: the email did not open', await shown());

// Gmail's viewer: a full-window dialog with focus in it.
await page.evaluate(() => {
  const v = document.createElement('div');
  v.className = 'aLF-aPX aLF-aPX-aLK-';
  v.setAttribute('role', 'dialog');
  v.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.8)';
  // Focus sits on a plain div in it (live), not on the dialog itself.
  const f = document.createElement('div');
  f.className = 'aLF-aPX-auR';
  f.tabIndex = -1;
  f.style.cssText = 'width:100%;height:100%';
  v.append(f);
  document.body.append(v);
  f.focus();
  if (!location.hash.includes('?projector=1')) history.replaceState(null, '', location.hash + '?projector=1');
  // Gmail's split list, after the viewer: ↓ ↑ there move it to the next / previous email (the fake's j does that).
  document.addEventListener('keydown', (e) => {
    if (/^Arrow(Down|Up)$/.test(e.key) && e.target.closest?.('.aLF-aPX')) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', keyCode: 74, bubbles: true }));
  });
  // Gmail's j / k act on the keypress (live): seen here, at window capture, they move the list the same way.
  window.addEventListener('keypress', (e) => {
    if ((e.key === 'j' || e.key === 'k') && e.isTrusted) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, keyCode: e.key === 'j' ? 74 : 75, bubbles: true }));
  }, true);
});
for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'j', 'k', 'j', 'ArrowLeft', 'ArrowRight']) {
  await page.keyboard.press(key);
  await page.waitForTimeout(350);
}
const during = await shown();
console.log('viewer up, keys pressed: shown', during);
if (during !== names[1]) console.log('FAIL keys with the attachment viewer up changed the open email to', during);

// The viewer gone: ↓ goes on to the next email as before.
await page.evaluate(() => { document.querySelector('.aLF-aPX').remove(); history.replaceState(null, '', location.hash.replace('?projector=1', '')); });
await page.locator('div[role=main] .Nu.S3 h2.hP').click();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(900);
const after = await shown();
console.log('viewer gone, ↓: shown', after);
if (after !== names[2]) console.log('FAIL ↓ after the viewer closed did not open the next email', after);
if (errs.length) console.log('FAIL page errors', errs);
await ctx.close();
