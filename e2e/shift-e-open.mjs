// Shift+E is gone (Jay 2026-12-14). With an email open it must do nothing:
// no bundle cleared, and Gmail never sees it (QA 2026-12-11: in full view
// focus sits on Gmail's scroller, and Gmail took Shift+E as a plain e).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
// Like Gmail's full view: o hides the list while the email is open, u closes
// the email and shows the list again (live check 2026-12-12: with the list
// hidden, Shift+E waited for rows that never showed and did nothing).
const F = "document.querySelector('table.F').style.display";
const fixture = fs.readFileSync(process.argv[3], 'utf8').replace("if(e.keyCode===79){", `if(e.keyCode===85){document.getElementById('rd').style.display='none';${F}=''}if(e.keyCode===79){${F}='none';`);
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2000);
const panel = () => page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].map(b => b.getAttribute('title')).join(' '));
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);
await page.keyboard.press('o');
await page.waitForTimeout(400);
// Focus where Gmail keeps it in full view: a scroller around the main area.
await page.evaluate(() => { const c = document.querySelector('.col'); c.tabIndex = -1; c.focus(); });
const before = await panel();
await page.keyboard.press('Shift+E');
// With Caps Lock on, Shift+E arrives as key "e" with shiftKey: Gmail took that as a plain e.
const cdp = await ctx.newCDPSession(page);
for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69, modifiers: 8, ...(type === 'keyDown' ? { text: 'e' } : {}) });
await page.waitForTimeout(4500);
const hash = await page.evaluate(() => decodeURIComponent(location.hash));
const after = await panel();
const keys = await page.evaluate(() => (window.__keys || []).filter((k) => /^[eE]:69:true$/.test(k)).length);
console.log('before', before, '| after', after, '| hash', hash, '| trusted e reached the page', keys);
if (before !== after) console.log('FAIL Shift+E changed the bundles');
if (!hash.includes('newsletters')) console.log('FAIL Shift+E moved away from the bundle');
if (keys) console.log('FAIL Gmail saw the Shift+E');
console.log('errors', errs);
await ctx.close();
