// Gmail slow to answer: a Refresh whose pages take longer than 3s to come. The
// old list was then read as the new page: page 1 counted again as page 2, and
// the rest of the inbox dropped (live 2026-12-22, Q152: 193 conversations
// became 100, one bundle 41 → 15). And a page that never comes: the bundle
// comes back, with its counts as they were.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
await ctx.addInitScript(() => { localStorage.setItem('fake-page-size', '4'); localStorage.setItem('gb-debug', '1'); });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
if (process.env.LOG) page.on('console', (m) => /dbg/.test(m.text()) && console.log('   ', m.text().slice(0, 140)));
let failed = false;
const fail = (m) => { failed = true; console.log('FAIL', m); };
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => {
  // Gmail's toolbar, with the pager in it, as in real Gmail.
  const t = document.createElement('div'); t.className = 'G-atb'; t.setAttribute('gh', 'tm'); t.style.height = '40px';
  document.querySelector('[role=main]').prepend(t);
  t.append(document.getElementById('pager'));
  window.__panel = () => { const sr = document.querySelector('gmail-bundles-panel').shadowRoot; return [...sr.querySelectorAll('.bun')].map((b) => b.querySelector('.name').textContent + '=' + b.querySelector('.c').textContent).sort().join(' ') + ' | ' + sr.querySelector('.sum')?.textContent; };
  // What the list area shows: our copy while it is up, else Gmail's own rows.
  window.__shown = () => {
    const snap = document.getElementById('gb-snap');
    const rows = [...(snap ?? document.querySelector('table.F')).querySelectorAll('tr.zA')].filter((r) => r.getBoundingClientRect().height > 0);
    return rows.map((r) => r.querySelector('[data-thread-id]').getAttribute('data-thread-id').slice(-4)).join(',');
  };
});
await page.waitForTimeout(2500);
const click = (name) => page.evaluate((n) => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find((b) => b.textContent.includes(n)).click(), name);
await click('Work');
await page.waitForTimeout(3800);
// A first Refresh at normal speed reads every page: the counts to keep.
await page.click('div[act="20"]');
await page.waitForFunction(() => document.body.classList.contains('gb-refreshing'), null, { timeout: 5000 }).catch(() => {});
await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 30000 });
await page.waitForTimeout(1500);

async function refresh(name, keep, freeAfter = 0) {
  const before = await page.evaluate(() => {
    window.__seen = { panel: new Set(), shown: new Set() };
    window.__tick = setInterval(() => { __seen.panel.add(__panel()); __seen.shown.add(__shown()); }, 50);
    window.__routes = [];
    return { panel: __panel(), shown: __shown(), hash: location.hash };
  });
  await page.evaluate((k) => localStorage.setItem('fake-route-keep', String(k)), keep);
  const t0 = Date.now();
  await page.click('div[act="20"]');
  if (freeAfter) setTimeout(() => page.evaluate(() => localStorage.removeItem('fake-route-keep')).catch(() => {}), freeAfter);
  await page.waitForFunction(() => document.body.classList.contains('gb-refreshing'), null, { timeout: 5000 });
  await page.waitForFunction(() => !document.body.classList.contains('gb-refreshing'), null, { timeout: 90000 }).catch(() => fail(`${name}: Refresh never ended`));
  const took = Date.now() - t0;
  await page.waitForTimeout(1000);
  const r = await page.evaluate(() => { clearInterval(window.__tick); return { panel: __panel(), shown: __shown(), hash: location.hash, routes: window.__routes, panels: [...__seen.panel], lists: [...__seen.shown] }; });
  await page.evaluate(() => localStorage.removeItem('fake-route-keep'));
  console.log(name, 'took', took, 'ms, routes', JSON.stringify(r.routes));
  console.log('  before', before.panel, '\n  after ', r.panel);
  if (r.panel !== before.panel) fail(`${name}: the panel's counts changed`);
  if (r.panels.length > 1) fail(`${name}: other counts on the way: ${r.panels.slice(1, 4).join('  //  ')}`);
  if (r.hash !== before.hash) fail(`${name}: not back on the bundle: ${r.hash}`);
  if (r.shown !== before.shown) fail(`${name}: another list: ${r.shown}`);
  if (r.lists.length > 1) fail(`${name}: the list changed on the way: ${r.lists.map((x) => x || 'BLANK').join('  //  ')}`);
}
await refresh('slow (4.5s a page)', 4500);
// The first page never comes: Gmail answers again once we are on the way back.
await refresh('no answer', 60000, 14000);
console.log('errors', JSON.stringify(errs));
if (errs.length) failed = true;
console.log(failed ? 'refresh-slow: FAIL' : 'refresh-slow: ok');
await ctx.close();
process.exit(failed ? 1 : 0);
