// How a still picture of an email gives way to the email itself, in every frame, in a real browser: only it lays the
// email out (the new structure, on Gmail's page as it was seen live: e2e/lib/v2.mjs). The rule and its reasons are in
// lib/engine/giveWay.ts, its cases in giveWay.test.ts. Here Gmail has the text of an email 88px too high for the first
// 60ms, as the real one has (live rounds 21 and 22):
// - j, and k back at once: the text of the email stands in one place from when the picture has come to it, and where the
//   wheel turned on the picture the email is as far down.
// - Closed and opened again within two seconds: the email stands there from the next frame on, as a picture first
//   (lib/screen/reopen.ts). It comes in with the page, in one motion to its end: once it is seen in full it stays so, in
//   its place, and the email takes over from it only then.
// - A tab opened on an email that is scrolled before its label chips are there: they come once, and nothing goes on moving.
// node e2e/v2-give-way.mjs <extension dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, labels: ['Work'] }));
const short = (n) => Number(idOf(n).split(':')[1]).toString(16).padStart(16, '0');
const rest = (ms = 700) => page.waitForTimeout(ms);
const stage = (is) => until(page, (is) => document.documentElement.getAttribute('data-tidings-stage') === is, is, 30_000);
const open = async (hash, more = {}) => {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 }, headAfter: 60, ...more }));
  await page.goto(GMAIL + hash);
};
const upNow = async (n) => {
  await until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
  await rest();
};
/** From here on, in every frame: whether a picture is seen or the email, where its text stands, how far down it is, whether it is still coming in. */
const watch = () =>
  page.evaluate(() => {
    const me = (window.__me = {});
    window.__seen = [];
    const look = () => {
      if (window.__me !== me) return;
      const still = document.getElementById('tidings-email-still');
      const from = still ?? document.querySelector('div[role="main"] h2.hP')?.closest('div.nH.bkK > div.nH');
      const text = from?.querySelector('div.a3s');
      const pane = from?.querySelector('div.Tm');
      if (text) window.__seen.push({ still: !!still, top: Math.round(text.getBoundingClientRect().top), down: Math.round(pane.scrollTop), aside: parseFloat(getComputedStyle(pane).translate) || 0, seen: +getComputedStyle(pane.firstElementChild).opacity * +getComputedStyle(pane).opacity, id: still ? null : document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id'), t: performance.now() });
      requestAnimationFrame(look);
    };
    look();
  });
const seen = () => page.evaluate(() => ((window.__me = null), window.__seen));
const uniq = (xs) => xs.filter((x, i) => x !== xs[i - 1]);

// ---- there and back ----
await open('#inbox');
await toInbox(page);
await rest(1200);
// (On the real one an email is up 0.22 to 0.27s after it was asked for.)
await page.evaluate(() => {
  for (const id of window.gmail.box.keys()) window.gmail.loaded.add(id);
  window.gmail.againAfter = 245;
});
await page.keyboard.press('Enter');
await upNow(N);
await page.mouse.move(1000, 600);
for (const wheel of [0, 240]) {
  const what = `j and k${wheel ? ', and the wheel turned on the picture' : ''}`;
  await page.evaluate(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0));
  await rest(200);
  await watch();
  await page.keyboard.press('j');
  await page.waitForTimeout(200);
  await page.keyboard.press('k');
  if (wheel) {
    await until(page, () => !!document.getElementById('tidings-email-still'));
    await page.mouse.wheel(0, wheel);
  }
  await upNow(N);
  const frames = await seen();
  const from = frames.findIndex((f) => f.still);
  const pictures = frames.filter((f) => f.still);
  check(`${what}: a picture of the email stands there, and then the email, with no way back`, uniq(frames.slice(from).map((f) => f.still)), [true, false]);
  const [last, first, ...others] = [pictures.at(-1), ...frames.slice(from + pictures.length)];
  check(`${what}: the text of the email stands where the picture has it, from its first frame on (1px)`, [Math.abs(first.top - last.top) <= 1, uniq(others.map((f) => f.top)).filter((top) => top !== first.top)], [true, []]);
  check(`${what}: as far down as the picture, and seen as well`, [first.down, first.seen > 0.95, last.seen > 0.95], [wheel, true, true]);
  console.log(`     ${what}: the picture for ${Math.round(first.t - pictures[0].t)} ms`);
}

// ---- closed, and opened again ----
// (Gmail can have an email it had up before back sooner than the picture has come in: 0.07 to 0.13s live, round 24.)
for (const [gap, again] of [[200, 120], [700, 245]]) {
  await page.evaluate((ms) => (window.gmail.againAfter = ms), again);
  await page.evaluate(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0));
  await rest(200);
  await page.keyboard.press('Escape');
  await stage('list');
  await page.waitForTimeout(gap);
  await page.keyboard.press('Enter');
  await stage('read-split');
  await watch();
  const pictured = await page.evaluate(() => !!document.getElementById('tidings-email-still'));
  await upNow(N);
  const frames = await seen();
  check(`Escape, ${gap} ms, Enter: the email is there before Gmail has it, as a picture, and gives way to it`, [pictured, uniq(frames.map((f) => f.still))], [true, [true, false]]);
  check(`Escape, ${gap} ms, Enter: its text stands in one place`, uniq(frames.map((f) => f.top)).length, 1);
  // (More of it is seen from frame to frame, and it is nearer to its place.)
  check(`Escape, ${gap} ms, Enter: it never goes out of sight again, nor back`, frames.filter((f, i) => i && (f.seen < frames[i - 1].seen || f.aside > frames[i - 1].aside)), []);
  const before = frames.filter((f) => f.still).at(-1);
  check(`Escape, ${gap} ms, Enter: the picture is there in full, in its place, before the email takes over`, [before.seen, before.aside], [1, 0]);
  console.log(`     Escape, ${gap} ms, Enter: the email itself ${Math.round(frames.find((f) => !f.still).t - frames[0].t)} ms after its picture`);
}

// ---- scrolled before its chips are there ----
await open('#inbox/' + short(N - 5), { chipsAfter: 1_500 });
await stage('read-split');
await page.mouse.move(1000, 600);
await page.mouse.wheel(0, 240);
await until(page, () => !!document.querySelector('div[role="main"] h2.hP + div .hN'));
await rest(300);
await watch();
await rest(600);
const after = await seen();
check('a tab opened on an email that was scrolled before its chips came: nothing goes on moving after them', [uniq(after.map((f) => f.top)).length, uniq(after.map((f) => f.down)).length, after[0].down >= 240], [1, 1, true]);

report(b.errs);
await b.close();
