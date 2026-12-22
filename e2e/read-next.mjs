// Right split, an email open: ↓ / ↑ open the next / previous email in the pane
// and the pane stays (Jay 2026-12-16; it took ← ↓ → before, the pane closing
// and opening each time). The motion Jay picked: the list cursor glides to
// its row, the email leaves moving up and the next one rises in. Quick
// presses skip the motion; past the last row the email bounces; Space pages
// through the email; only an email that stays a moment is marked read.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-more-news', '5'); localStorage.setItem('fake-pane-stuck', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3800);

const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('div[role=main] tr.zA')].filter(r => r.offsetParent);
  const pane = document.querySelector('div[role=main] .Nu.S3');
  const h2 = pane?.querySelector('h2.hP');
  return {
    cur: rows.findIndex(r => r.classList.contains('btb')),
    n: rows.length,
    name: rows.map(r => r.querySelector('[name]')?.getAttribute('name')),
    shown: h2?.textContent ?? null,
    paneW: pane ? Math.round(pane.getBoundingClientRect().width) : 0,
    jk: window.__jk || 0,
    scroll: pane ? Math.round(pane.scrollTop) : 0,
    keys: (window.__keys || []).join(' '),
  };
});
// Pre-paint sampler: the pane's width, what it shows, the content's opacity and move, the cursor copy.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const pane = document.querySelector('div[role=main] .Nu.S3');
    const c = pane?.firstElementChild;
    const cs = c ? getComputedStyle(c) : null;
    const m = cs && cs.transform !== 'none' ? new DOMMatrixReadOnly(cs.transform).m42 : 0;
    const copy = document.querySelector('.gb-cursor-copy');
    // Gmail can empty the pane before the email has faded out: then the still copy over it fades out.
    const fz = !pane.querySelector('h2.hP') && document.querySelector('#gb-pane-freeze')?.firstElementChild;
    const fcs = fz ? getComputedStyle(fz) : null;
    const fm = fcs && fcs.transform !== 'none' ? new DOMMatrixReadOnly(fcs.transform).m42 : 0;
    f.push({ t: Math.round(performance.now() - t0), w: Math.round(pane.getBoundingClientRect().width), h2: (fz ? fz.querySelector('h2.hP')?.textContent : pane.querySelector('h2.hP')?.textContent) ?? '-', op: fcs ? +(+fcs.opacity).toFixed(2) : cs ? +(+cs.opacity).toFixed(2) : null, y: Math.round(fz ? fm : m), frozen: fz ? 1 : 0, copy: copy ? Math.round(new DOMMatrixReadOnly(getComputedStyle(copy).transform === 'none' ? undefined : getComputedStyle(copy).transform).m42) : null });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

await page.locator('tr.zA.btb').focus();
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(900);
let s = await state();
console.log('opened', JSON.stringify({ cur: s.cur, shown: s.shown, paneW: s.paneW, n: s.n }));
if (!s.paneW || s.shown !== s.name[0]) console.log('FAIL → did not open the first email', JSON.stringify(s));
const rows = s.n;

// ↓: the next email, the pane never goes away, and the motion runs.
let p = sample(700);
await page.keyboard.press('ArrowDown');
let f = await p;
s = await state();
console.log('↓ frames', JSON.stringify(f.filter((x, i) => i === 0 || JSON.stringify({ ...x, t: 0 }) !== JSON.stringify({ ...f[i - 1], t: 0 }))).slice(0, 1500));
if (s.cur !== 1 || s.shown !== s.name[1]) console.log('FAIL ↓ did not open the next email', JSON.stringify({ cur: s.cur, shown: s.shown, want: s.name[1] }));
if (s.jk !== 1) console.log('FAIL ↓ should send Gmail one j, sent', s.jk);
if (f.some((x) => x.w === 0)) console.log('FAIL the pane went away while the emails changed');
const out = f.filter((x) => x.h2 === s.name[0] && x.op !== null && x.op < 1);
const inn = f.filter((x) => x.h2 === s.name[1] && x.op !== null && x.op < 1 && x.y > 0);
if (!out.length) console.log('FAIL the first email did not fade out');
if (out.some((x) => x.y > 0)) console.log('FAIL the first email moved down, it should leave upwards');
if (!inn.length) console.log('FAIL the next email did not rise in from below');
const copies = f.filter((x) => x.copy !== null);
if (!copies.length) console.log('FAIL the cursor did not glide');
else if (!(copies[0].copy < 0)) console.log('FAIL the cursor copy should start at the row above', JSON.stringify(copies[0]));
await page.waitForTimeout(300);
if (await page.evaluate(() => !!document.querySelector('.gb-cursor-copy') || document.body.classList.contains('gb-cursor-gliding'))) console.log('FAIL the cursor copy stayed after the glide');

// ↑: back to the first, rising from above.
p = sample(700);
await page.keyboard.press('ArrowUp');
f = await p;
s = await state();
if (s.cur !== 0 || s.shown !== s.name[0]) console.log('FAIL ↑ did not open the previous email', JSON.stringify({ cur: s.cur, shown: s.shown }));
if (!f.some((x) => x.h2 === s.name[0] && x.op < 1 && x.y < 0)) console.log('FAIL ↑: the email should come in from above');

// Quick presses: every one lands, no motion after the first, and only the last email is marked read.
await page.waitForTimeout(500);
await page.evaluate(() => { window.__keys = []; });
const jk0 = s.jk;
p = sample(900);
for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60); }
f = await p;
await page.waitForTimeout(600);
s = await state();
console.log('quick', JSON.stringify({ cur: s.cur, shown: s.shown, jk: s.jk - jk0, keys: s.keys }));
if (s.cur !== 3 || s.shown !== s.name[3]) console.log('FAIL quick ↓↓↓ should end on the fourth email', JSON.stringify({ cur: s.cur, shown: s.shown }));
// Counted by the keys: the fake's own count skips a j that comes while its pane is empty (CI, 2026-12-22).
const js = (s.keys.match(/j:74/g) || []).length;
if (js !== 3) console.log('FAIL quick ↓↓↓ should send three j, sent', js);
// The first press of a run still moves; the ones that follow quickly don't.
const quickOnes = [s.name[2], s.name[3]];
if (f.some((x) => quickOnes.includes(x.h2) && x.op !== null && x.op < 1 && x.y > 0)) console.log('FAIL quick presses still ran the rise-in motion');
if ((s.keys.match(/I:73/g) || []).length > 1) console.log('FAIL emails passed quickly were marked read', s.keys);

// Space / Shift+Space page through the email.
const top0 = s.scroll;
await page.keyboard.press('Space');
await page.waitForTimeout(700);
s = await state();
if (!(s.scroll > top0 + 200)) console.log('FAIL Space did not page down the email', top0, s.scroll);
const down = s.scroll;
await page.keyboard.press('Shift+Space');
await page.waitForTimeout(700);
s = await state();
if (!(s.scroll < down - 200)) console.log('FAIL Shift+Space did not page up', down, s.scroll);
if (s.cur !== 3) console.log('FAIL Space moved the cursor', s.cur);

// Presses ~200ms apart: each one runs the glide, and the next lands while the
// cursor copy is still there. Gmail ignores j / k while anything sits before its
// list table (live 2026-12-16: the keys were lost, the pane went blank and closed).
await page.waitForTimeout(500);
let jkA = (await state()).jk;
for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); }
await page.waitForTimeout(600);
s = await state();
console.log('spaced', JSON.stringify({ cur: s.cur, shown: s.shown, jk: s.jk - jkA }));
if (s.cur !== 5 || s.shown !== s.name[5]) console.log('FAIL ↓ ↓ 200ms apart should end on the sixth email', JSON.stringify({ cur: s.cur, shown: s.shown }));
if (s.jk - jkA !== 2) console.log('FAIL ↓ ↓ 200ms apart should send two j, sent', s.jk - jkA);

// A press while Gmail has emptied the pane between two emails is still ours (↑ this time).
await page.waitForTimeout(500);
jkA = s.jk;
await page.keyboard.press('ArrowUp');
const gap = await page.evaluate(() => new Promise((done) => {
  const pane = document.querySelector('div[role=main] .Nu.S3');
  const t0 = performance.now();
  const look = () => (!pane.querySelector('h2.hP') ? done(true) : performance.now() - t0 > 300 ? done(false) : setTimeout(look, 1));
  look();
}));
await page.keyboard.press('ArrowUp');
await page.waitForTimeout(800);
s = await state();
console.log('in the gap', JSON.stringify({ gap, cur: s.cur, shown: s.shown, jk: s.jk - jkA, paneW: s.paneW }));
if (!gap) console.log('FAIL the test never saw the pane empty between emails');
if (s.cur !== 3 || s.shown !== s.name[3] || !s.paneW) console.log('FAIL ↑ pressed while the pane was empty was lost or went to Gmail', JSON.stringify({ cur: s.cur, shown: s.shown, paneW: s.paneW }));

// Past the last row: no j, a bounce.
for (let i = s.cur; i < rows - 1; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400); }
await page.waitForTimeout(300);
const jkEnd = (await state()).jk;
await page.waitForTimeout(200);
await page.keyboard.press('ArrowDown');
const bounced = await page.evaluate(() => document.querySelector('div[role=main] .Nu.S3').firstElementChild.getAnimations().length > 0);
await page.waitForTimeout(400);
s = await state();
if (s.jk !== jkEnd) console.log('FAIL ↓ on the last email sent Gmail a j');
if (!bounced) console.log('FAIL ↓ on the last email did not bounce');
if (s.cur !== rows - 1 || !s.paneW) console.log('FAIL ↓ on the last email moved or closed', JSON.stringify({ cur: s.cur, paneW: s.paneW }));

// ← still closes.
await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(700);
s = await state();
if (s.paneW) console.log('FAIL ← did not close the email');

// → again: the email shows in a pane with a height (Gmail left it at 0 after the close: a white pane, live 2026-12-16).
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(700);
const re = await page.evaluate(() => { const p = document.querySelector('div[role=main] .Nu.S3'); return { h: Math.round(p.getBoundingClientRect().height), h2: !!p.querySelector('h2.hP') }; });
console.log('reopen', JSON.stringify(re));
if (!re.h2 || !(re.h > 100)) console.log('FAIL → after ← showed the email in a pane with no height (white)', JSON.stringify(re));
console.log('errors', JSON.stringify(errs));
await ctx.close();
