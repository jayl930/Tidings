// Reading, e, z: the email back stands in the pane on a still copy until the
// list is searched again. ← then did not hold: it opened again ~3s later
// (QA 2026-12-22, Q232). And e, →, z in the list, quickly: the z was taken for
// the → still waiting, and the email stayed archived (Q233). And ← in the moment
// Gmail undoes it (~0.3s): Gmail still had the email in its pane, so it opened again (Q271).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/key|left|open|undo|label|copy/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { for (const k of ['fake-split', 'fake-split-read', 'fake-keep-place', 'fake-nav-closes']) localStorage.setItem(k, '1'); localStorage.setItem('fake-more-news', '9'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-label-menu', '1'); localStorage.setItem('fake-label-out-ms', '900'); localStorage.setItem('fake-label-toast-ms', '250'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const look = () => page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none'); const nm = r => r?.querySelector('[name]')?.getAttribute('name'); return { rows: rows.map(nm), cur: nm(rows.find(r => r.classList.contains('btb'))), pane: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null, panel: document.activeElement?.tagName === 'GMAIL-BUNDLES-PANEL' }; });
const names = (await look()).rows;
const press = async (k, ms) => { await page.keyboard.press(k); await page.waitForTimeout(ms); };
const check = async (what, gone, on, open) => {
  const s = await look();
  console.log(what, JSON.stringify(s));
  if (s.rows.join() !== names.filter((_, i) => !gone.includes(i)).join()) console.log(`FAIL ${what}: the list has ${s.rows}`);
  if (s.cur !== names[on]) console.log(`FAIL ${what}: the cursor is on ${s.cur}, not ${names[on]}`);
  if (s.pane !== (open ? names[on] : null)) console.log(`FAIL ${what}: the pane shows ${s.pane}, not ${open ? names[on] : 'nothing'}`);
};
for (let i = 0; i < 3; i++) await press('ArrowDown', 150);
await press('ArrowRight', 1200);
for (const gap of [150, 280, 300, 900]) {
  await press('e', 1500); await press('z', gap); await press('ArrowLeft', 700);
  if ((await look()).panel) console.log(`FAIL z, ${gap}ms, ←: the keys went to the panel`);
  // The copy still up is the full-width list's by now, not the narrow one beside the email.
  const w = await page.evaluate(() => ['#gb-snap', 'div[role=main]:not(#gb-snap):not(#gb-snap-tb)'].map((q) => Math.round(document.querySelector(q)?.getBoundingClientRect().width ?? 0)));
  if (w[0] && w[0] !== w[1]) console.log(`FAIL z, ${gap}ms, ←: the copy is ${w[0]}px wide, the list ${w[1]}px`);
  await page.waitForTimeout(5500);
  await check(`e, z, ${gap}ms, ←`, [], 3, false);
  await press('ArrowRight', 1200);
}
await press('ArrowLeft', 900);
await press('e', 100); await press('ArrowRight', 40); await press('z', 6500);
await check('e, →, z', [], 3, false);
console.log('errors', errs);
await ctx.close();
