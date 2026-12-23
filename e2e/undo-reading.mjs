// Right split, reading: e archives the open email and the next one shows.
// z then: Gmail undid it, but the list kept 15 of 16 and the pane the next
// email until the email was closed (QA 2026-12-17, E1). Now Undo is the
// reverse of e: the conversation is back in the list at once, in its place,
// and opens in the pane again, the cursor on it.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot|key/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
  return { names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), cur: rows.findIndex(r => r.classList.contains('btb')), shown: [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null };
});
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const snap = document.getElementById('gb-snap');
    const rows = snap ? [...snap.querySelectorAll('tr.zA')] : [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent && r.style.display !== 'none');
    // The split shown, not one Gmail keeps hidden from a view drawn before.
    const list = [...document.querySelectorAll('div[role=main] .Nu.tf')].find(l => l.offsetParent);
    const pane = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent);
    f.push({ t: Math.round(performance.now() - t0), snap: !!snap, names: rows.map(r => r.querySelector('[name]')?.getAttribute('name')), lw: list ? Math.round(list.getBoundingClientRect().width) : 0, rh: !snap ? (rows[0]?.getBoundingClientRect().height ?? 0) : 0, sw: snap ? Math.round(snap.getBoundingClientRect().right) : 0, pl: pane ? Math.round(pane.getBoundingClientRect().left) : 0, two: snap ? (snap.querySelector('tr.zA')?.getBoundingClientRect().height ?? 0) : 0, shown: document.querySelector('#gb-pane-freeze h2.hP')?.textContent ?? null, email: !!pane?.querySelector('h2.hP') || !!document.getElementById('gb-pane-freeze') });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

const start = await state();
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
const name = start.names[1];
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1000);
const reading = await state();
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const after = await state();
const rec = sample(2800);
await page.keyboard.press('z');
const f = await rec;
await page.waitForTimeout(1000);
const end = await state();
const firstBack = f.find(x => x.names.includes(name));
const blank = f.filter(x => !x.names.length).length;
console.log(JSON.stringify({ name, reading: reading.shown, after: { n: after.names.length, shown: after.shown }, backAt: firstBack?.t, blank, end }));
if (reading.shown !== name) console.log('FAIL → did not open the email');
if (after.names.includes(name) || after.shown === name) console.log('FAIL e did not archive the open email');
if (!firstBack || firstBack.t > 250) console.log(`FAIL the conversation was not back in the list at once (${firstBack?.t}ms)`);
if (blank) console.log(`FAIL ${blank} frames with no rows`);
// The split stays as it is: the list keeps its width and an email (or its still copy) is always in the pane.
const widths = [...new Set(f.map(x => x.lw))];
const noEmail = f.filter(x => !x.email).map(x => x.t);
console.log(JSON.stringify({ widths, noEmail: noEmail.length }));
if (Math.max(...widths) - Math.min(...widths) > 2) console.log(`FAIL the list changed width while Gmail searched (${widths.join(', ')}): the split closed`);
// The copy stands in the list's column, in the split's row look, not over the email full width (QA 2026-12-17, live).
const over = f.filter(x => x.snap && x.pl && x.sw > x.pl + 1);
if (over.length) console.log(`FAIL the copy reaches over the email (right ${over[0].sw} > pane ${over[0].pl}) in ${over.length} frames`);
const rowH = f.find(x => !x.snap && x.rh)?.rh;
const flat = f.filter(x => x.snap && rowH && Math.abs(x.two - rowH) > 1);
if (flat.length) console.log(`FAIL the copy's rows are ${flat[0].two}px high, the list's ${rowH}px`);
// The still copy is of the email coming back, not of the next one (3.6s live 2026-12-22, Q207).
const still = [...new Set(f.map(x => x.shown).filter(Boolean))];
console.log('still copy of', still);
if (still.length !== 1 || still[0] !== name) console.log('FAIL the pane stood on another email while Gmail searched');
if (noEmail.length) console.log(`FAIL ${noEmail.length} frames with an empty pane (from ${noEmail[0]}ms)`);
if (end.names.length !== start.names.length) console.log(`FAIL ${end.names.length} rows after Undo, not ${start.names.length}`);
if (end.names[end.cur] !== name) console.log(`FAIL the cursor is on ${end.names[end.cur]}, not on the conversation back`);
if (end.shown !== name) console.log(`FAIL the pane shows ${end.shown}, not the email that came back`);

// 2. Gmail puts the row back in its list itself (it does at times live): no search, the row still
// comes back with the motion, and the email opens again.
// Its "Action undone" shows after the row (~140ms live): shown first, now and then on a busy machine, we search for it, as in 1.
await page.evaluate(() => { localStorage.setItem('fake-undo-readd', '1'); localStorage.setItem('fake-undo-toast-late', '100'); });
await page.keyboard.press('e');
await page.waitForTimeout(1200);
const after2 = await state();
const rec2 = page.evaluate(() => new Promise((done) => {
  const f = []; const t0 = performance.now();
  const tick = () => { const r = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].find(r => r.offsetParent && r.querySelector('[name]')?.getAttribute('name') === 'TLDR'); f.push(r ? +(+getComputedStyle(r).opacity).toFixed(2) : null); if (performance.now() - t0 < 900) requestAnimationFrame(tick); else done(f); };
  requestAnimationFrame(tick);
}));
await page.keyboard.press('z');
const ops = (await rec2).filter(o => o !== null);
await page.waitForTimeout(800);
const end2 = await state();
console.log(JSON.stringify({ after2: { n: after2.names.length, shown: after2.shown }, ops: [ops[0], ops.at(-1)], hash: await page.evaluate(() => location.hash.slice(-4)), end2 }));
if (after2.shown === name || after2.names.includes(name)) console.log('FAIL round 2: e did not archive the open email');
if (!(ops[0] < 0.5 && ops.at(-1) === 1)) console.log(`FAIL round 2: the row Gmail put back popped in (first frame ${ops[0]}, last ${ops.at(-1)})`);
if (end2.shown !== name) console.log(`FAIL round 2: the pane shows ${end2.shown}, not the email that came back`);
if (end2.names.length !== start.names.length) console.log(`FAIL round 2: ${end2.names.length} rows`);
console.log('errors', errs);
await ctx.close();
