// What the user looks at in an email stays where it is through all of this with hands off: Enter, e e, Space, the trip
// for what waits; z z, Gmail building the email anew after its own Undo, the trip for that. The exact keys of live
// round 26, STOP 1, where the text was 304px further up after each of them: 751, 1055, 1359, 1663. The rule and its
// reasons: lib/engine/line.ts, giveWay.ts, lib/screen/stay.ts. Every painted frame is looked at, after its layout.
// - The pictures in the mail are <img>s, and get their height one by one after the text is there: 0.7 to 1.6 s, or the
//   first ones last (so a trip begins with a picture over an email that is not whole yet).
// - In each frame the first line in sight is within 1px of where it was, and it is the same email. (A picture that is not
//   as high yet as it was says nothing.) What stands further down in the window has two seconds, and is in its place at the end.
// More of it: SCENES=<email>[:<when its pictures come>[:<how often Space>]],... with the names in TEXTS and COMES below; FILM=1 says every change.
// node e2e/v2-place-holds.mjs <extension dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const rest = (ms = 700) => page.waitForTimeout(ms);
let nr = 0;
const svg = (h, n) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='600' height='${h}'><rect width='600' height='${h}' fill='#cde'/><text y='20'>${n}</text></svg>`)}`;
const img = (h, same) => `<img class="fake-picture" data-height="${h}" style="display:block;height:${h}px" src="${svg(h, same ? 'x' : ++nr)}">`;
const P = (s) => `<p style="margin:0;height:40px">${s}</p>`;
const L = (from, to, say = (i) => `Line ${i}.`) => Array.from({ length: to - from }, (_, i) => P(say(from + i))).join('');
const HEIGHTS = [42, 262, 300, 180, 500, 90];
const plain = (k) => { let s = ''; for (let i = 0; i < 6; i++) s += (i < k ? img(HEIGHTS[i]) : '') + L(i * 12, i * 12 + 12); return s; };
const cell = (s, more = '') => `<table cellpadding="0" cellspacing="0" width="100%"><tbody><tr><td width="20">&nbsp;</td><td ${more}>${s}</td><td width="20"></td></tr></tbody></table>`;
const TEXTS = {
  one: plain(1), two: plain(2), three: plain(3), four: plain(4), five: plain(5), six: plain(6),
  tables: cell(img(42) + cell(L(0, 8))) + cell(img(262)) + cell(L(8, 20) + cell(img(300), 'height="1" style="font-size:0"')) + `<table width="100%"><tr><td>${img(200)}</td><td>${L(20, 26)}</td></tr><tr><td>${L(26, 32)}</td><td>${img(400)}</td></tr></table>` + cell(L(32, 70)),
  same: img(42) + L(0, 10, () => 'Read more') + img(262) + L(0, 30, (i) => (i % 3 ? 'Read more' : 'Buy now')) + img(300) + L(0, 30, () => 'Read more'),
  sameimg: img(60, 1) + L(0, 4) + img(60, 1) + L(4, 10) + img(60, 1) + img(60, 1) + L(10, 20) + img(60, 1) + L(20, 60),
  big: img(100) + L(0, 3) + img(3000) + L(3, 40),
  bigonly: img(3200),
  bigs: img(900) + img(900) + img(900) + img(900),
  folded: img(42) + L(0, 25) + img(262) + L(25, 50) + `<div class="ajR" role="button"></div><div class="gmail_quote" style="display:none">${img(300) + L(50, 80)}</div>`,
  unfolded: img(42) + L(0, 8) + `<div class="ajR" role="button"></div><div class="gmail_quote">${img(262) + L(8, 80) + img(300)}</div>`,
  thread: img(262) + L(0, 30) + img(100) + L(30, 60),
};
const film = () => page.evaluate(() => {
  const me = (window.__me = {});
  window.__film = [];
  const scope = () => document.getElementById('tidings-email-still') ?? document.querySelector('div[role="main"] h2.hP')?.closest('div.nH.bkK > div.nH');
  const marks = (from) => [...(from?.querySelectorAll('div.a3s p, div.a3s img') ?? [])];
  const scrolls = document.querySelector('div.Tm:has(h2.hP)');
  const { top, bottom } = scrolls.getBoundingClientRect();
  // (What stands behind the bar over the email is not in sight.)
  const pane = { top: top + scrolls.clientTop, bottom };
  const inSight = marks(scope()).map((el, i) => [i, el.getBoundingClientRect()]).filter(([, r]) => r.height && r.bottom > pane.top + 1 && r.top < pane.bottom - 1);
  const highs = marks(scope()).map((el) => el.getBoundingClientRect().height);
  const which = window.__which = [...new Set([inSight[0], inSight[inSight.length >> 1], inSight.at(-1)].map((x) => x?.[0]))];
  const probe = document.documentElement.appendChild(document.createElement('div'));
  probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden';
  const t0 = performance.now();
  const seen = new ResizeObserver(() => {
    const from = scope();
    const all = marks(from);
    const still = from?.id === 'tidings-email-still';
    window.__film.push({ t: Math.round(performance.now() - t0), still, email: from?.querySelector('h2.hP')?.textContent ?? null, tops: which.map((i) => (all[i]?.tagName === 'IMG' && all[i].getBoundingClientRect().height < highs[i] - 1 ? 'late' : all[i]?.getClientRects().length ? Math.round(all[i].getBoundingClientRect().top) : null)), down: Math.round(from?.querySelector('div.Tm')?.scrollTop ?? -1), high: from?.querySelector('div.bh')?.scrollHeight, times: window.gmail?.rebuilds.times });
  });
  seen.observe(probe);
  let n = 0;
  const tick = () => { if (window.__me !== me) return seen.disconnect(), probe.remove(); probe.style.width = `${1 + (++n % 2)}px`; requestAnimationFrame(tick); };
  tick();
});
const cut = async (what, ways) => {
  const all = await page.evaluate(() => ((window.__me = null), window.__film));
  const near = (a, c) => a.still === c.still && a.email === c.email && a.times === c.times && a.tops.every((x, i) => x === c.tops[i] || Math.abs(x - c.tops[i]) <= 1);
  const steps = all.filter((f, i) => i === 0 || !near(f, all[i - 1]));
  const off = all[0].tops.map((_, i) => { const xs = all.map((f) => f.tops[i]).filter((x) => x !== 'late'); return xs.some((x) => x === null) ? 'gone' : Math.max(...xs.map((x) => Math.abs(x - xs[0]))); });
  const ends = all.at(-1).tops.map((x, i) => (x === null ? 'gone' : x - all[0].tops[i]));
  const ms = (i) => all.reduce((sum, f, j) => sum + (j && (f.tops[i] === null || f.tops[i] === 'late' || Math.abs(f.tops[i] - all[0].tops[i]) > 1) ? f.t - all[j - 1].t : 0), 0);
  const red = off[0] === 'gone' || off[0] > 1 || new Set(all.map((f) => f.email)).size > 1;
  console.log(`     first/middle/last in sight off by ${off.join('/')} for ${off.map((_, i) => ms(i)).join('/')} ms, at the end ${ends.join('/')}; built ${all.at(-1).times - all[0].times}x, picture ${all.filter((f, j) => j && f.still).length} frames`);
  check(`${what}: the same email in every frame, built anew, and the first line in sight where it was`, [new Set(all.map((f) => f.email)).size, all.at(-1).times > all[0].times, off[0] === 'gone' || off[0] > 1 ? off[0] : 'one place'], [1, true, 'one place']);
  if (ways !== 'slow') check(`${what}: at the end all of it is where it was`, ends.every((x) => Math.abs(x) <= 1) || ends, true);
  if (red || process.env.FILM) for (const f of steps) console.log('       ' + JSON.stringify(f));
};
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const quiet = async (last) => {
  await until(page, () => !Object.keys(localStorage).some((k) => /^tidings-owed(:|$)/.test(k)), null, 20_000);
  await rest(last);
};
const COMES = { late: [700, 1000, 1300, 1600], quick: [140, 440], cache: [], soon: [0, 0, 0, 0, 0, 0], six: [700, 880, 1060, 1240, 1420, 1600], back: [1600, 1300, 1000, 700], slow: [1600, 2000, 2600] };
const wanted = (process.env.SCENES ?? 'four:back,tables').split(',');
for (const scene of wanted) {
  const [text, ways = 'late', spaces = '1'] = scene.split(':');
  const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, labels: ['Work'] }));
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await page.evaluate(() => localStorage.clear());
  b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 }, headAfter: 60, texts: Object.fromEntries(MAILS.map((m) => [m.id, TEXTS[text]])), pictures: COMES[ways] }, 'div.a3s{min-height:0}'));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest();
  if (text === 'thread') await page.evaluate(() => { for (const id of window.gmail.box.keys()) window.gmail.messages.set(id, [false, false, false]); });
  await page.keyboard.press('Enter');
  await upIs(N);
  await rest(2000);
  await page.keyboard.press('e');
  await rest(200);
  await page.keyboard.press('e');
  await upIs(N - 2);
  // (All its pictures are there.)
  await rest(Math.max(300, ...COMES[ways]) + 200);
  if (text === 'thread') await page.evaluate(() => { const p = document.querySelector('div.Tm:has(h2.hP)'); const last = [...p.querySelectorAll('div.a3s')].at(-1); p.scrollTop += last.getBoundingClientRect().top - p.getBoundingClientRect().top - p.clientTop; if (p.querySelectorAll('div.a3s').length !== 3) throw new Error('not three'); });
  for (let i = 0; i < +spaces; i++) await page.keyboard.press('Space'), await rest(450);
  await film();
  await quiet(3500);
  await cut(`${scene}: Enter, e e, Space, hands off`, ways);
  await film();
  await page.keyboard.press('z');
  await rest(130);
  await page.keyboard.press('z');
  await rest(3000);
  await quiet(3500);
  await cut(`${scene}: z z, hands off`, ways);
}
report(b.errs);
await b.close();
