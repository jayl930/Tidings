// Right split, reading: e, then z while the pane is empty between two emails.
// The copy of the list was the full-width list's and lay over the pane, and
// the email that came back did not open again (live 2026-12-22, Q209). And z
// with the next email in the pane showed nothing until Gmail offered its Undo
// (0.8-1.8s live): now the list and the pane both show it at once.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
if (process.env.DBGLOG) page.on('console', m => { if (/undo|snapshot|key|left/i.test(m.text())) console.log('   ', m.text().slice(0, 150)); });
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate((dbg) => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-route-delay', '1700'); localStorage.setItem('fake-undo-offer-ms', '900'); localStorage.setItem('fake-undo-toast-late', '300'); localStorage.setItem('fake-nav-closes', '1'); localStorage.setItem('fake-split-late', '1'); localStorage.setItem('fake-split-fetch', '700'); if (dbg) localStorage.setItem('gb-debug', '1'); }, !!process.env.DBGLOG);
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const round = async (gap, wait, max = 250) => {
const start = await page.evaluate(() => [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent).map(r => r.querySelector('[name]')?.getAttribute('name')));
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[1].classList.add('btb'); rows[1].focus(); });
// Gmail touches its list as its Undo shows: the page is read with the toast up (live: a count 7ms after the row was back).
await page.evaluate(() => { const poke = () => { const m = document.querySelector('div[role=main]:not(#gb-snap)'); const x = document.createElement('div'); m.append(x); setTimeout(() => x.remove(), 30); }; const seen = new WeakSet(); setInterval(() => { const l = document.getElementById('link_undo'); if (l && !seen.has(l)) { seen.add(l); poke(); } }, 10); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1500);
await page.keyboard.press('e');
if (gap) await page.evaluate(() => setTimeout(() => { const p = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent); const kids = [...p.children]; kids.forEach(k => k.remove()); setTimeout(() => { if (!p.querySelector('h2.hP')) p.append(...kids); }, 300); }, 600));
await page.waitForTimeout(wait);
const rec = page.evaluate(() => new Promise(done => { const f = []; const t0 = performance.now(); const tick = () => { const s = document.getElementById('gb-snap'), p = [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent); const r = s?.querySelector('tr.zA'); f.push({ t: Math.round(performance.now() - t0), n: s ? s.querySelectorAll('tr.zA').length : -1, sr: s ? Math.round(s.getBoundingClientRect().right) : 0, rh: r ? r.offsetHeight : 0, pl: p ? Math.round(p.getBoundingClientRect().left) : 0, fr: document.querySelector('#gb-pane-freeze h2.hP')?.textContent ?? null, em: !!p?.querySelector('h2.hP') }); if (performance.now() - t0 < 4000) setTimeout(tick, 16); else done(f) }; tick(); }));
await page.keyboard.press('z');
const f = await rec;
const up = f.filter(x => x.n >= 0);
const back = f.find(x => x.n === start.length && x.fr === 'TLDR');
console.log(JSON.stringify({ gap, wait, first: f[0], backAt: back?.t, right: Math.max(...up.map(x => x.sr)), pane: up[0]?.pl, last: f.at(-1) }));
if (!back || back.t > max) console.log(`FAIL z showed the email in the list and in the pane after ${back?.t}ms`);
const over = up.filter(x => x.pl && x.sr > x.pl + 1);
if (over.length) console.log(`FAIL the copy of the list reaches over the pane (${over[0].sr} > ${over[0].pl})`);
const other = f.slice(f.indexOf(back)).filter(x => x.fr && x.fr !== 'TLDR');
if (other.length) console.log(`FAIL the pane showed ${other[0].fr} meanwhile`);
const blank = f.filter(x => !x.fr && !x.em);
if (blank.length > 1) console.log(`FAIL the pane was empty in ${blank.length} looks, from ${blank[0].t}ms`);
if (!f.at(-1).em) console.log('FAIL the email did not open again');
const end = await page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent);
if (end !== 'TLDR') console.log(`FAIL the pane ends on ${end}`);
if (await page.evaluate(() => !!document.getElementById('gb-pane-freeze') || !!document.getElementById('gb-snap'))) console.log('FAIL a copy stayed up');
console.log('errors', errs);
};
await round(true, 700);
await round(false, 400);
// The email still on its way out, none in the pane yet.
await round(false, 60);
// Gmail offers its Undo already, and 9s after the z before: that one took the pane's copy away (Q210).
await round(false, 3200, 600);
await ctx.close();
