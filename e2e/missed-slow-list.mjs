// A bundle clicked while Gmail is still busy with the page: it draws the last
// bundle's list once more before this one's comes, and those rows were taken
// for this bundle's. Every conversation of it looked missed: searched by subject, and
// their label taken off and put on again (all 82 of a bundle, live 2026-12-22,
// Q205). Nothing is asked of Gmail but the bundle's own search.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [];
page.on('console', (m) => m.text().startsWith('drawn') && console.log(m.text()));
page.on('pageerror', (e) => errs.push(String(e)));
await page.addInitScript(() => { localStorage.setItem('fake-more-news', '20'); localStorage.setItem('fake-label-menu', '1'); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
const click = (n) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), n);
await click('Work');
await page.waitForTimeout(3000);
const labels = () => page.evaluate(() => data.filter((d) => d[2].includes('Newsletters')).length);
await page.evaluate(() => {
  localStorage.setItem('fake-route-keep', '9000');
  window.__least = 1e9;
  window.__hashes = [];
  setInterval(() => {
    window.__least = Math.min(window.__least, data.filter((d) => d[2].includes('Newsletters')).length);
    const h = decodeURIComponent(location.hash);
    if (window.__hashes.at(-1) !== h) window.__hashes.push(h);
  }, 10);
});
const before = await labels();
await click('Newsletters');
await page.waitForTimeout(1200);
// Gmail draws the last list again: a new email on top.
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')], news = rows[0].cloneNode(true);
  for (const el of [news, ...news.querySelectorAll('*')]) for (const a of [...el.attributes]) if (/\b10\d\d\b/.test(a.value)) el.setAttribute(a.name, a.value.replace(/\b10\d\d\b/, '1999'));
  news.id = 'news';
  rows[0].before(news);
  console.log('drawn again', news.querySelector('[data-thread-id]')?.dataset.threadId, rows.length);
});
await page.waitForTimeout(1500);
const under = await page.evaluate(() => (document.getElementById('gb-snap') ? 'copy' : document.querySelector('div[role=main] tr.zA .bog')?.textContent));
await page.waitForTimeout(14500);
const got = await page.evaluate(() => ({ least: window.__least, hashes: window.__hashes, rows: document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA').length }));
console.log('labelled', before, 'least at any time', got.least, 'rows', got.rows, 'subject searches', got.hashes.filter((h) => h.includes('subject:')).length);
if (under !== 'copy') console.log('FAIL the last list shows under the bundle’s header:', under);
if (got.least < before) console.log('FAIL the label was taken off', before - got.least, 'conversations');
if (got.hashes.some((h) => h.includes('subject:'))) console.log('FAIL the bundle was searched by subject:', got.hashes.at(-1).slice(0, 120));
if (got.rows !== before) console.log('FAIL the bundle does not show its own list', got.rows);
console.log('errors', JSON.stringify(errs));
if (errs.length) console.log('FAIL page errors');
await ctx.close();
