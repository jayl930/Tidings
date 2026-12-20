// Gmail switches its theme by swapping a style element in <head> (plus a
// body class): no list change follows. The panel kept the old theme until
// the next click in Gmail, so after Dark -> Default its text drew light on
// light (live 2026-12-20). The panel must follow the head change alone.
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
await page.waitForTimeout(3600);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(2500);
const dark = () => page.evaluate(() => document.body.classList.contains('gb-dark'));
let fail = 0;
if (await dark()) { console.log('FAIL light page starts dark'); fail++; }
// Dark: a new style in head only.
await page.evaluate(() => { const s = document.createElement('style'); s.id = 'fake-theme'; s.textContent = 'body,.col,[role=main]{background:#1f1f1f !important}'; document.head.append(s); });
await page.waitForTimeout(400);
if (!(await dark())) { console.log('FAIL panel did not turn dark after the head style change'); fail++; }
// Back to light: the style goes away.
await page.evaluate(() => document.getElementById('fake-theme').remove());
await page.waitForTimeout(400);
if (await dark()) { console.log('FAIL panel stayed dark after the theme went back to light'); fail++; }
if (errs.length) { console.log('FAIL page errors', errs); fail++; }
console.log(fail ? 'FAILED' : 'theme-switch passed');
await ctx.close();
process.exit(fail ? 1 : 0);
