// Gmail's other pages on mail.google.com (an email in its own window: Cmd-click
// a row or "Open in new window"; print views) are left alone. Live the panel
// came up in a popout and sent it to Home: the email never showed (QA Q75,
// 2026-12-19). The app page itself still gets the panel.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const errs = [];
const fail = (...a) => console.log('FAIL', ...a);
const look = async (url) => {
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(url);
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => ({
    panel: !!document.querySelector('gmail-bundles-panel'),
    hash: location.hash,
    hidden: getComputedStyle(document.querySelector('div[role=main]')).visibility === 'hidden',
    ours: document.querySelectorAll('[id^="gb-"], [id^="gmail-bundles"]').length,
  }));
  await page.close();
  return r;
};
for (const url of [
  'https://mail.google.com/mail/u/0/popout?ver=x&search=query&th=%23thread-f:1001&cvid=1',
  'https://mail.google.com/mail/u/0/?ik=abc&view=pt&search=all&permthid=thread-f:1001',
]) {
  const r = await look(url);
  console.log(url.replace(/\?.*/, '?…'), JSON.stringify(r));
  if (r.panel || r.ours) fail('the panel or our page parts came up on', url);
  if (r.hash) fail('the page was sent elsewhere', r.hash);
  // (the fake's main area is visible from the start; our first-load hide only runs on the app page)
}
const app = await look('https://mail.google.com/mail/u/0/#inbox');
console.log('app page', JSON.stringify(app));
if (!app.panel) fail('the panel did not come up on Gmail\'s app page');
console.log('errors', errs);
await ctx.close();
