// Refresh in a bundle after an email was left open in the inbox (QA Q128,
// live 2026-12-21). Gmail's right split keeps the email open in a list and
// opens it again when the list shows again, marking it read: a mail read in
// the plain inbox and unread since was marked read by a Refresh in a bundle.
// After an email was left open in #inbox, the refresh reads the inbox's
// search instead of going to #inbox.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('fake-split', '1'); });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
// Folded beside an open email the panel shows no names: those counts are left out.
const counts = () => page.evaluate(() => Object.fromEntries([...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].filter((b) => b.querySelector('.name')).map((b) => [b.querySelector('.name').textContent, b.querySelector('.c')?.textContent])));
const openBundle = async (name) => {
  await page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.querySelector('.name').textContent === n).click(), name);
  await page.waitForTimeout(2500);
};
const inboxRoute = (r) => /^#inbox(\/p\d+)?$/.test(r);
async function refresh(label) {
  const from = await page.evaluate(() => location.hash);
  await page.evaluate(() => { window.__routes = []; });
  await page.click('div[act="20"]');
  await page.waitForTimeout(14000);
  const routes = await page.evaluate(() => window.__routes || []);
  const hash = await page.evaluate(() => location.hash);
  console.log(label, 'routes', JSON.stringify(routes), hash === from ? 'back on the bundle' : `ended on ${hash}`, JSON.stringify(await counts()));
  if (hash !== from) console.log(`FAIL ${label} the refresh should come back to the bundle`);
  return routes;
}

await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(3600);
await openBundle('Work');
const BUNDLE = await page.evaluate(() => location.hash);

// No email left open in the inbox: the read goes through #inbox as before.
const plain = await refresh('nothing left open:');
if (!plain.some(inboxRoute)) console.log('FAIL with nothing left open the read should go through #inbox');
const before = await counts();

// The plain inbox with an email open beside it, then a bundle.
await page.evaluate(() => { location.hash = '#inbox'; });
await page.waitForTimeout(2500);
await page.locator('tr.zA').first().click();
await page.waitForTimeout(1500);
const opened = await page.evaluate(() => [...document.querySelectorAll('div[role=main] h2.hP')].some((h) => h.offsetParent !== null));
console.log('email open in the inbox:', opened);
if (!opened) console.log('FAIL the test could not open an email in the inbox');
// The panel is folded beside an open email: go to the bundle by its address.
await page.evaluate((h) => { location.hash = h; }, BUNDLE);
await page.waitForTimeout(2500);
const kept = await refresh('email left open in the inbox:');
if (kept.some(inboxRoute)) console.log('FAIL the refresh went to #inbox, where Gmail opens the email left open again and marks it read');
if (!kept.includes('#search/in:inbox')) console.log("FAIL the refresh should read the inbox's search");
const after = await counts();
if (Object.keys(after).length && JSON.stringify(after) !== JSON.stringify(before)) console.log('FAIL counts after reading the search differ', JSON.stringify(before), JSON.stringify(after));
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
