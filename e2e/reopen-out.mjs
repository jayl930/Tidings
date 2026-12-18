// Right split: hover Archive on the email just closed, then on the row below. Gmail drops the rows ~2.5s
// later and shows the first email again by itself, though no row was ever ticked (live 2026-12-18, Q43).
// An email whose row left the list never opens unasked: the pane stays hidden and it is closed again.
// After z it may come back (Undo), and a row the user clicks still opens.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const trace = []; page.on('console', (m) => { const t = m.text(); if (/selection|re-opened|slide out|row button/.test(t)) trace.push(t.replace(/^.*?dbg /, '').slice(0, 120)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { for (const k of ['fake-split', 'fake-reopen', 'fake-reopen-out', 'fake-row-buttons', 'gb-debug']) localStorage.setItem(k, '1'); localStorage.setItem('fake-more-news', '6'); localStorage.setItem('fake-row-button-ms', '2400'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const r = pane?.getBoundingClientRect();
    const email = !!pane && r.width > 0 && getComputedStyle(pane).visibility !== 'hidden' && !!pane.querySelector('h2.hP');
    const p = f[f.length - 1];
    if (!p || p.email !== email) f.push({ t: Math.round(performance.now() - t0), email });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);
const paneHolds = () => page.evaluate(() => !!document.querySelector('div[role=main] .Nu.S3 h2.hP'));
const archiveBtn = (i) => page.evaluate((i) => { const b = document.querySelectorAll('#tb tr.zA:not([style*="display: none"]) li.bqX.brq')[i].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, i);

// Open the first email and close it.
await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(800);
if (!(await paneHolds())) console.log('FAIL the email did not open with →');
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(1500);
if (await paneHolds()) console.log('FAIL the email did not close with ←');

// Hover Archive on it, then 0.45s later on the row that took its place.
const before = await page.evaluate(() => window.__reopens);
const s = sample(4000);
let p = await archiveBtn(0);
await page.mouse.click(p.x, p.y);
await page.waitForTimeout(450);
p = await archiveBtn(0);
await page.mouse.click(p.x, p.y);
const frames = await s;
const reopens = (await page.evaluate(() => window.__reopens)) - before;
console.log('hover archive x2: reopens by Gmail', reopens, 'frames', JSON.stringify(frames));
if (!reopens) console.log('FAIL the fake Gmail did not re-open (test is not testing anything)');
if (frames.some((f) => f.email)) console.log('FAIL an archived email showed by itself', JSON.stringify(trace));
await page.waitForTimeout(300);
if (await paneHolds()) console.log('FAIL the re-opened email was left in the pane', JSON.stringify(trace));

// A row the user clicks right after still opens and stays.
await page.waitForTimeout(500);
const row = await page.evaluate(() => { const b = document.querySelector('#tb tr.zA:not([style*="display: none"]) [name]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
await page.mouse.click(row.x, row.y);
await page.waitForTimeout(1500);
if (!(await paneHolds())) console.log('FAIL a row clicked after the archives did not open');
console.log('errors', JSON.stringify(errs));
await ctx.close();
