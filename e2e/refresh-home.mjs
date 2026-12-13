// Refresh on Home keeps Home's sections (QA 2026-12-13): Gmail redraws the
// list as the refresh button is pressed, and the frozen copy taken then
// showed Home's rows flat, newest first, for the ~2s the inbox was read:
// leaving Home for #inbox cleared Home's marks from the copy too.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
// Same rows as home.mjs: two sections.
fixture = fixture
  .replace("['Linear','3 issues',['Work'],1,1]", "['Linear','3 issues',['Work'],1,0,0,1,0,1]")
  .replace("['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0]", "['Priya','Roadmap',['Work','3.Clients/1. Active/Acme'],0,0,0,0,1,1]")
  .replace("['Stripe','Receipt',['Receipts'],0]", "['Stripe','Receipt',['Receipts'],0,0,0,1,1,1]")
  .replace('<td><div class="ar as">${d[2]', '<td class="apU"><span aria-label="${d[6]?\'Starred\':\'Not starred\'}"></span></td><td>${d[7]?\'<div class="pG" aria-label="Important because of the people in the conversation."></div>\':\'\'}<div class="ar as">${d[8]?\'<div class="at" title="Inbox">Inbox</div>\':\'\'}${d[2]');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(4000);
const before = await page.evaluate(() => document.querySelectorAll('div[role=main] tr.zA.gbh-row').length);
console.log('home section rows', before);
if (!before) console.log('FAIL Home should start in sections');
await page.evaluate(() => {
  // Like Gmail: pressing refresh redraws the rows (fresh elements, none of our marks).
  const btn = [...document.querySelectorAll('div[act="20"]')].find((b) => b.offsetParent);
  btn.addEventListener('mousedown', () => {
    for (const r of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')) {
      const c = r.cloneNode(true);
      c.className = [...r.classList].filter((x) => !x.startsWith('gbh-')).join(' ');
      c.removeAttribute('style');
      c.firstElementChild?.removeAttribute('data-gbh-name');
      r.replaceWith(c);
    }
  }, true);
  window.__flat = 0; window.__snapFrames = 0; window.__on = true;
  const tick = () => {
    if (!window.__on) return;
    const snap = document.getElementById('gb-snap');
    if (snap && getComputedStyle(snap).display !== 'none') {
      window.__snapFrames++;
      const rows = snap.querySelectorAll('tr.zA');
      if (rows.length && !snap.querySelector('tr.zA.gbh-row')) window.__flat++;
    }
    requestAnimationFrame(tick);
  };
  tick();
});
await page.click('div[act="20"]');
await page.waitForFunction(() => document.body.classList.contains('gb-refreshing'), null, { timeout: 6000 }).catch(() => console.log('FAIL refresh never started'));
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(800);
const r = await page.evaluate(() => { window.__on = false; return { hash: location.hash.slice(0,30), body: document.body.className, rows: document.querySelectorAll('div[role=main] tr.zA').length, flat: window.__flat, snap: window.__snapFrames, after: document.querySelectorAll('div[role=main] tr.zA.gbh-row').length }; });
console.log('refresh', JSON.stringify(r));
if (!r.snap) console.log('FAIL refresh should freeze the list under a copy');
if (r.flat) console.log(`FAIL the frozen copy showed Home's rows flat for ${r.flat} frames`);
if (!r.after) console.log('FAIL Home should be in sections after refresh');
console.log('errors', errs);
await ctx.close();
