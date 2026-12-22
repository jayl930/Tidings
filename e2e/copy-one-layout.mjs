// z right after e builds the copy of the list. It read the page, changed it,
// read it again, five times: in real Gmail each read after a change is ~80ms
// of style and layout, and the page stood still for 0.35s before the email
// came back (live 2026-12-22, Q199). Reads first, then the changes: styled
// anew once for the reads, not again for each part of the copy.
// And Gmail's own :has() rules have the whole page styled for anything put in
// it: neither Gmail's rows, hidden under the copy, nor the copy's rows far
// out of sight are part of that (0.13s with 82 rows, live 2026-12-22, Q206).
// The third time Gmail offers its Undo already, as with a z a moment later: its
// toast, and the list for the debug log, were read after the copy went up (Q252).
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], head = '</head>';
// Rows as Gmail's (flex), more in each of them, and rules like Gmail's own.
const page0 = fs.readFileSync(process.argv[3], 'utf8'), fixture = page0.replace(head, `<style>tr.zA { display: flex; height: 20px; padding: 10px 0; } table.F, table.F tbody { display: block; } :has(.aoZ):focus { outline: none; } :has(> *) .zzz > :not(.q) { color: red; }</style><script>addEventListener('DOMContentLoaded', () => { const fill = () => { for (const b of document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA .bog')) if (!b.querySelector('i')) for (let i = 0; i < 30; i++) b.append(document.createElement('i')); }; new MutationObserver(fill).observe(document.body, { childList: true, subtree: true }); })</script>${head}`);
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.addInitScript(() => { for (const [k, v] of Object.entries({ 'fake-more-news': 70, 'fake-route-delay': 1200, 'fake-route-hold': 300, 'fake-undo-offer-ms': 1200 })) localStorage.setItem(k, String(v)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(5000);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3000);
for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150); }
const cdp = await ctx.newCDPSession(page);
const ev = []; cdp.on('Tracing.dataCollected', d => ev.push(...d.value));
for (const [k, gap] of [700, 700, 1700].entries()) {
  ev.length = 0;
  await page.keyboard.press('e');
  await page.waitForTimeout(gap);
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', categories: 'devtools.timeline' });
  await page.keyboard.press('z');
  await page.waitForTimeout(250);
  const copy = await page.evaluate(() => !!document.getElementById('gb-snap'));
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  const keys = ev.filter(e => e.name === 'EventDispatch' && e.args?.data?.type === 'keydown').sort((a, b) => (b.dur ?? 0) - (a.dur ?? 0));
  const inKey = keys[0] ? ev.filter(e => e.name === 'UpdateLayoutTree' && e.ts >= keys[0].ts && e.ts <= keys[0].ts + keys[0].dur) : null;
  const styles = inKey ? inKey.length : -1, elements = Math.max(0, ...(inKey ?? []).map(e => e.args?.elementCount ?? 0));
  const rows = await page.evaluate(() => document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA *').length);
  console.log(`z ${k + 1}: copy up ${copy} | styled inside the key ${styles} times, ${elements} elements at most; Gmail's rows hold ${rows}`);
  const offered = gap > 1200;
  if (!offered && rows < 1000) console.log('FAIL the rows hold too little: the test proves nothing');
  // One screen of the copy, not the list twice over.
  if (!offered && elements > rows * 0.7) console.log('FAIL rows out of sight are styled too');
  if (!copy || styles < 0) console.log('FAIL no copy, or no key in the trace: the test proves nothing');
  // (The fake looks for its Undo link itself: once more.)
  if (styles > (offered ? 2 : 1)) console.log('FAIL the page is styled anew more than once before the copy shows');
  await page.waitForTimeout(4500);
}
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
