// Gmail writes a row's whole className when its cursor moves (j/k): Home's
// section classes went with it and one frame showed the rows without their
// headings and gaps (live 2026-12-18, Q38: on entering Home, at our own
// cursor-to-top). Every frame keeps the sections.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Like Gmail: the cursor's class change rewrites className, dropping classes it doesn't know.
const mv = "const own=r=>r.className.split(' ').filter(c=>c&&!c.startsWith('gbh')&&c!=='btb').join(' ');";
fixture = fixture
  .replace("if(e.keyCode===74&&i<rows.length-1){rows[i].classList.remove('btb');rows[i+1].classList.add('btb');e.preventDefault()}", `if(e.keyCode===74&&i<rows.length-1){${mv}rows[i].className=own(rows[i]);rows[i+1].className=own(rows[i+1])+' btb';e.preventDefault()}`)
  .replace("if(e.keyCode===75&&i>0){rows[i].classList.remove('btb');rows[i-1].classList.add('btb');e.preventDefault()}", `if(e.keyCode===75&&i>0){${mv}rows[i].className=own(rows[i]);rows[i-1].className=own(rows[i-1])+' btb';e.preventDefault()}`);
if (!fixture.includes("const own=r=>")) { console.log('FAIL fixture: j/k lines not found'); process.exit(0); }
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => {
  window.__bad = []; window.__frames = 0;
  const f = () => {
    const rows = [...document.querySelectorAll('div[role=main]:not([id]) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
    if (document.body.classList.contains('gb-home-on') || rows.some(r => r.classList.contains('gbh-row'))) {
      window.__frames++;
      const off = rows.filter(r => !r.classList.contains('gbh-row'));
      if (off.length && window.__home) window.__bad.push(off.length);
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')][0].click());
await page.waitForTimeout(800);
await page.evaluate(() => { window.__home = 1; });
await page.waitForTimeout(1500);
const n = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not([id]) tr.zA.gbh-row')].length);
console.log('home rows with sections', n);
if (!n) console.log('FAIL Home has no sections');
await page.evaluate(() => document.querySelector('tr.zA.btb')?.focus());
for (const k of ['j', 'j', 'k', 'j', 'k', 'k']) { await page.keyboard.press(k); await page.waitForTimeout(120); }
await page.waitForTimeout(300);
const bad = await page.evaluate(() => window.__bad);
console.log('frames with rows out of their sections', bad.length);
if (bad.length) console.log('FAIL rows lost their Home sections for', bad.length, 'frame(s) when the cursor moved');
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
