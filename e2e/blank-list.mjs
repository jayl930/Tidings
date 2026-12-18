// A bundle's list is never blank while Gmail searches (QA 2026-12-17):
//  1. first visit after a page load (D30): only Home had been on screen, so
//     no bundle row had a copy and the list sat blank until Gmail's rows came;
//  2. a click on a bundle while an email is open (D10): no copy was drawn
//     over an open email, and the list was blank once Gmail left the email;
//  3. back from an email to the list Gmail searches again (K4: ← after an
//     undo), blank meanwhile.
// Checked per frame, just before paint: rows on screen (ours or Gmail's) or
// Gmail's "no results" cell, never neither.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const click = (name) => page.evaluate((name) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.querySelector('.name')?.textContent.trim() === name).click(), name);
const sampler = () => page.evaluate(() => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  window.__frames = [];
  let flip = 0;
  new ResizeObserver(() => {
    const vis = (r) => { const b = r.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(r).visibility !== 'hidden'; };
    const snap = [...document.querySelectorAll('#gb-snap tr.zA')].filter(vis);
    const real = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(vis);
    const none = [...document.querySelectorAll('div[role=main]:not(#gb-snap) td.TC')].some(vis);
    const email = [...document.querySelectorAll('div[role=main] h2.hP')].some(vis);
    window.__frames.push({ t: Math.round(performance.now()), snap: snap.length, real: real.length, none, email, hash: location.hash });
  }).observe(probe);
  const tick = () => { probe.style.width = `${1 + (flip ^= 1)}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const now = () => page.evaluate(() => performance.now());
const framesSince = (t) => page.evaluate((t) => window.__frames.filter((f) => f.t >= t), t);
let fail = false;
/** Frames with nothing in the list: no rows, no "no results", no email. */
function check(name, fs) {
  const blank = fs.filter((f) => !f.snap && !f.real && !f.none && !f.email);
  const ms = blank.length ? blank.at(-1).t - blank[0].t + 16 : 0;
  console.log(`${name}: ${fs.length} frames, ${blank.length} blank (~${ms}ms), snapshot in ${fs.filter((f) => f.snap).length}`);
  if (blank.length > 1) { fail = true; console.log(`FAIL ${name}: the list was blank`, JSON.stringify(blank.slice(0, 2))); }
}

// 1. A fresh load lands on Home; Gmail is slow to search, as live.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
// Load again: the panel knows the inbox from last time, but only Home's rows were on screen.
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4500);
console.log('after load:', decodeURIComponent(await page.evaluate(() => location.hash)));
await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
await sampler();
let t = await now();
await click('Receipts');
await page.waitForTimeout(1500);
check('first visit to Receipts after load', await framesSince(t));
// Work has a mail its label search misses: Gmail is sent on to the search that adds it.
t = await now();
await click('Work');
await page.waitForTimeout(2500);
check('first visit to Work (missed mail added)', await framesSince(t));

// 2. An email open (Gmail's full view: the list is gone, the email shows), then a click on a visited bundle.
await click('Newsletters');
await page.waitForTimeout(1500);
await click('Work');
await page.waitForTimeout(1500);
// Gmail's full view: the hash ends with the thread, the list goes, the email shows.
// (The fake's own router is out of the way meanwhile: it knows no email hashes.)
const openEmail = async () => {
  await page.evaluate(() => {
    window.__route = route;
    window.route = () => {};
    document.querySelector('table.F').style.display = 'none';
    document.getElementById('rd').style.display = 'block';
    history.pushState(null, '', location.hash + '/FMfcgzQbfLmhzPqfPXxkMBqGrvShxxxx');
    dispatchEvent(new HashChangeEvent('hashchange'));
  });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.route = window.__route; });
};
// Gmail leaves the email at once and draws the list when its search is done (fake: route).
await page.evaluate(() => addEventListener('hashchange', () => {
  if (/\/[A-Za-z0-9]{16,}$/.test(location.hash)) return;
  // A beat after the hash: our script sees the email still open when the hash changes.
  setTimeout(() => {
    document.getElementById('rd').style.display = 'none';
    document.querySelector('table.F').style.display = '';
  }, 30);
}, true));
await openEmail();
await page.waitForTimeout(800);
t = await now();
await click('Newsletters');
await page.waitForTimeout(1500);
check('click Newsletters with an email open', await framesSince(t));

// 3. Back from an email to the same list: Gmail searches it again.
await openEmail();
await page.waitForTimeout(800);
t = await now();
await page.evaluate(() => { history.back(); });
await page.waitForTimeout(1500);
check('back to the list from an email', await framesSince(t));

// 4. A long inbox: after a load only its first page was on screen. A bundle with
// mail there and on later pages shows its newer rows at once (D30, live: blank 0.6-1s).
await page.evaluate(() => { localStorage.removeItem('fake-route-delay'); localStorage.setItem('fake-page-size', '3'); localStorage.setItem('fake-more-news', '2'); });
for (const h of ['#inbox', '#inbox/p2', '#inbox/p3', '#inbox']) {
  await page.goto('https://mail.google.com/mail/u/0/' + h);
  await page.reload(); // a new page each time (goto to another hash only changes the hash)
  await page.waitForTimeout(h === '#inbox' ? 4500 : 3000);
}
await page.evaluate(() => localStorage.setItem('fake-route-delay', '700'));
await sampler();
t = await now();
await click('Newsletters');
await page.waitForTimeout(1500);
const f4 = await framesSince(t);
check('first visit to Newsletters, older mail on later inbox pages', f4);
const most = Math.max(...f4.map((f) => f.snap));
console.log('rows in the copy', most, '; Gmail\'s rows', f4.at(-1).real);
// Pages 2 and 3 were on screen in the loads before: their rows' copies were
// saved then (Jay's pick A, 2026-12-18), so all 4 show at once. Without them
// only the 2 newest would (no gap above Gmail's later rows either way).
if (most !== 4 || f4.at(-1).real !== 4) { fail = true; console.log('FAIL expected all 4 rows at once (2 from this load, 2 saved), then Gmail\'s 4'); }
await page.evaluate(() => { localStorage.removeItem('fake-page-size'); localStorage.removeItem('fake-more-news'); });

await page.evaluate(() => localStorage.removeItem('fake-route-delay'));
console.log(fail ? 'blank list: problems above' : 'blank list ok');
console.log('errors', JSON.stringify(errs));
await ctx.close();
