// Reading one email after the other by the keys, as it is painted (the new structure, on Gmail's page as it was seen
// live: e2e/lib/v2.mjs). The rules are in lib/screen/reading.ts, their scenes in reading.test.ts. Here:
// - Down and up beside our list: the email that is up and Gmail's buttons over it fade out as one, the next one rises
//   in, and the cursor glides to its new row, each at the place and as strong as in the structure in use at every
//   moment (its numbers: lib/gmail-dom/readMotion.ts). The motions are read at the same moments however fast the
//   machine is: each is halted in the frame it begins in, looked at moment by moment, and let go on.
// - The next email stands, once it is in, where it stands when it is opened from the list.
// - A run of quick steps, and a key held down: an email is on show in every frame that was painted, in its place and in
//   full. Only the first one of the run and the last come up, and what was passed by is unread in Gmail.
// - Our list scrolls after the cursor: a row out of sight comes to the middle in a glide, and the wheel stops it.
// - Space and Shift+Space page the email, the arrows scroll one that is up alone, the next one starts at its top.
// - Nothing of it moves for a user who asked for less motion.
// node e2e/v2-read-next.mjs <extension dir>
import { decodePng, record } from './lib/frames.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const N = 40;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { subject: i % 2 ? 'Short' : 'A subject with enough words in it that it goes on for more than one line in any window we look at here' }));
/** The text of an email has a colour of its own, to be found in the pictures. */
const TEXT = [250, 120, 0];
const press = (key) => page.keyboard.press(key);
const rest = (ms = 700) => page.waitForTimeout(ms);
async function open(split) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split }, `div.a3s { background: rgb(${TEXT}); }`));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest();
}
/** The email `n` is up in Gmail's reader, and nothing moves any more. */
const upNow = async (n) => {
  await until(page, (id) => /^read/.test(document.documentElement.getAttribute('data-tidings-stage')) && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
  await rest();
};
/** Where the email that is up stands, and its buttons: px. */
const places = () =>
  page.evaluate(() => ['div[role="main"] h2.hP', 'div.aeH .T-I[act="7"]', 'div[role="main"] .a3s'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top].map((v) => Math.round(v * 10) / 10); }));

const MOMENTS = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
/** From here on each motion of the email, its buttons and the cursor is read at these parts of its time as it begins. Every frame is looked at too: the email that is up, how much of it, how far from its place. */
const watch = () =>
  page.evaluate((moments) => {
    window.__met = [];
    window.__frames = [];
    window.__watch = (window.__watch ?? 0) + 1;
    const mine = window.__watch;
    const done = new WeakSet(document.getAnimations());
    const name = (el) => (el.matches('div.aeF') ? 'email' : el.matches('div.aeH') ? 'buttons' : el.parentElement?.matches('.tidings-cursor-layer') ? 'cursor' : null);
    const down = (el) => {
      const s = getComputedStyle(el);
      return Math.round(((parseFloat(s.translate.split(' ')[1]) || 0) + (el.matches('.aeH') || s.transform === 'none' ? 0 : new DOMMatrixReadOnly(s.transform).m42)) * 100) / 100;
    };
    const look = () => {
      if (window.__watch !== mine) return;
      for (const a of document.getAnimations()) {
        const el = a.effect?.target;
        const who = el && a.constructor.name === 'Animation' && a.timeline === document.timeline ? name(el) : null;
        if (!who || done.has(a)) continue;
        done.add(a);
        const ms = a.effect.getTiming().duration;
        a.pause();
        const at = moments.map((m) => {
          // (At its very end it is over, and shows nothing of itself but what stays.)
          a.currentTime = Math.min(m * ms, ms - 0.01);
          return [Math.round(+getComputedStyle(el).opacity * 1000) / 1000, down(el)];
        });
        a.currentTime = 0;
        a.play();
        window.__met.push({ who, ms, at });
      }
      const email = document.querySelector('div.nH.bkK div.Tm > div.aeF');
      const up = document.querySelector('div[role="main"] h2.hP');
      window.__frames.push([document.documentElement.getAttribute('data-tidings-stage'), up?.getAttribute('data-thread-perm-id') ?? null, email ? +getComputedStyle(email).opacity : null, email ? down(email) : null, Math.round(document.querySelector('#tidings-list .tf').scrollTop)]);
      requestAnimationFrame(look);
    };
    look();
  }, MOMENTS);
const met = () => page.evaluate(() => window.__met.splice(0));
const frames = () => page.evaluate(() => window.__frames.splice(0));

/** A curve as CSS has it, at the part `x` of its time. */
function curve(x1, y1, x2, y2) {
  const at = (a, c, t) => 3 * a * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + t ** 3;
  return (x) => {
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 40; i++) at(x1, x2, (lo + hi) / 2) < x ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    return at(y1, y2, lo);
  };
}
// The structure in use: the email goes with 'ease-in', the next one and the cursor come with its own curve.
const GOES = curve(0.42, 0, 1, 1);
const COMES = curve(0.2, 0, 0, 1);
const EASE_OUT = curve(0, 0, 0.58, 1);
const near = (at, want) => at.every(([o, y], i) => Math.abs(o - want[i][0]) < 0.01 && Math.abs(y - want[i][1]) < 0.1);
/** The motions there are, each at every moment as it is to be. `want`: [who, ms, (part of the time) => [how much of it, how far down]]. */
const motions = (what, got, want) => {
  check(`${what}: what moves, and for how long`, got.map((m) => `${m.who} ${m.ms}`), want.map(([who, ms]) => `${who} ${ms}`));
  for (const [i, [who, , fn]] of want.entries()) {
    const expected = MOMENTS.map((m) => fn(m).map((v) => Math.round(v * 1000) / 1000));
    check(`${what}: the ${who} at every moment`, got[i] && near(got[i].at, expected) ? 'as it is to be' : { is: got[i]?.at, should: expected }, 'as it is to be');
  }
};
const leaves = (way) => (m) => [1 - GOES(m), -way * 10 * GOES(m)];
const rises = (way) => (m) => [COMES(m), way * 18 * (1 - COMES(m))];
const step = (way) => [['email', 110, leaves(way)], ['buttons', 110, leaves(way)], ['cursor', 150, (m) => [1, -way * 80 * (1 - COMES(m))]], ['email', 220, rises(way)], ['buttons', 220, rises(way)]];

// ---- one step at a time ----
await open(true);
await press('Enter');
await upNow(N);
await watch();
await press('ArrowDown');
await upNow(N - 1);
motions('down', await met(), step(1));
const seen = await frames();
check('down: Gmail’s reader stands beside our list in every frame, with one of the two emails in it', [...new Set(seen.map(([stage, id]) => `${stage} ${id}`))], [`read-split ${idOf(N)}`, `read-split ${idOf(N - 1)}`]);
const byKey = await places();
await press('j');
await upNow(N - 2);
motions('j', await met(), step(1));
const long = await places();
await press('ArrowUp');
await upNow(N - 1);
motions('up', await met(), step(-1));
check('the email stands where it stood when it came up from the other side', await places(), byKey);
await press('k');
await upNow(N);
motions('k', await met(), step(-1));
check('an email with a subject as long stands in the same place, though the one before was laid out another way', await places(), long);
await press('k');
await rest();
/** There and back, each half with the curve. */
const gives = (m) => [1, 10 * EASE_OUT_AND_BACK(m)];
const EASE_OUT_AND_BACK = (m) => { const p = EASE_OUT(m); return p < 0.5 ? p * 2 : 2 - p * 2; };
motions('up from the first email', await met(), [['email', 260, gives], ['buttons', 260, gives]]);
await press('u');
await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage')));
await rest();
await press('Enter');
await upNow(N);
check('it stands where it stands when it is opened from the list', await places(), long);
check('nothing of a motion is left on the page', await page.evaluate(() => [document.querySelectorAll('.tidings-cursor-layer').length, document.querySelectorAll('.tidings-cursor-glides').length]), [0, 0]);

// ---- quick steps ----
const rec = await record(page);
/** Whether a picture has the text of an email in it, in full strength, where the reader stands. */
const hasText = (png) => {
  const y = Math.round(png.height * 0.7);
  const x = Math.round(png.width * 0.8);
  const i = (y * png.width + x) * png.channels;
  return TEXT.every((v, k) => Math.abs(png.data[i + k] - v) <= 5);
};
check('(the text of an email is found in a picture)', hasText(decodePng(await page.screenshot())), true);
const unreadIn = () => page.evaluate(() => [...window.gmail.box.values()].filter((f) => f.unread).map((f) => Number(f.id.slice(9)) - 1000));
/** Gmail has marked this one as read: some time after it came up, up to 3.2s in this stand-in. */
const marked = (n) => until(page, (id) => !window.gmail.box.get(id).unread, idOf(n));
await met();
await frames();
/** The emails that came up, and what every frame showed. `cursor`: what moved of the cursor. */
const run = async (what, last, passed, cursor) => {
  await upNow(last);
  await rec.now();
  const [pictures, all, moved] = [rec.cut(), await frames(), await met()];
  const ids = [...new Set(all.map(([, id]) => id))].map((id) => id && Number(id.slice(9)) - 1000);
  check(`${what}: only the first and the last of the run come up`, ids, passed);
  check(`${what}: an email is up beside our list in every frame, in its place and in full`, all.filter(([stage, id, o, y]) => stage !== 'read-split' || id === null || o !== 1 || y !== 0), []);
  check(`${what}: and in every frame the browser painted`, pictures.filter((p) => !hasText(p)).length, 0);
  check(`${what}: neither the email nor its buttons move`, moved.map((m) => `${m.who} ${m.ms}`), cursor);
};
// (Two at once to begin with: the second one ends the motion of the first before a frame of it was painted.)
rec.cut();
await page.evaluate(async () => {
  const down = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true, cancelable: true }));
  down();
  for (let i = 0; i < 6; i++) {
    down();
    await new Promise((done) => setTimeout(done, 60));
  }
});
// (The cursor was gliding: that copy of it fades out where it is.)
await run('seven steps, 60ms apart', N - 7, [N, N - 7], ['cursor 150', 'cursor 100']);
await marked(N - 7);
/** Of the emails around that run: unread in Gmail, and on our list. */
const around = (n) => n > N - 9 && n < N - 2;
check('what was passed by is unread in Gmail, and so it is on our list', [(await unreadIn()).filter(around), (await page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row].zE')].map((r) => Number(r.getAttribute('data-tidings-row').slice(9)) - 1000))).filter(around)], [[37, 36, 35, 34, 32], [37, 36, 35, 34, 32]]);

// A key held down: the first press goes at once, and comes up before the keyboard begins to repeat it.
await page.keyboard.down('j');
await upNow(N - 8);
await met();
await frames();
rec.cut();
for (let i = 0; i < 10; i++) {
  await page.keyboard.down('j');
  await page.waitForTimeout(33);
}
await page.keyboard.up('j');
await run('j held down', N - 18, [N - 8, N - 18], []);
await rec.stop();
await marked(N - 18);
check('what was passed by with the key held down is unread in Gmail', (await unreadIn()).filter((n) => n <= N - 8 && n >= N - 18), [31, 30, 29, 28, 27, 26, 25, 24, 23]);

// ---- our list goes along ----
const stands = () => page.evaluate(() => {
  const box = document.querySelector('#tidings-list .tf');
  const [s, r] = [box, document.querySelector('#tidings-list [data-tidings-row].btb')].map((el) => el.getBoundingClientRect());
  return { scroll: Math.round(box.scrollTop), off: Math.round(r.top + r.height / 2 - (s.top + box.clientHeight / 2)), whole: r.top >= s.top - 1 && r.bottom <= s.top + box.clientHeight + 1 };
});
check('after the run the cursor is in sight', (await stands()).whole, true);
await press('u');
await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage')));
await rest();
/** The next step that scrolls our list, from the row the cursor is on: how far it was in every frame. */
const jump = async (stop) => {
  for (let i = 0; i < N; i++) {
    const was = await stands();
    await frames();
    if (stop) {
      await page.evaluate(() => {
        const box = document.querySelector('#tidings-list .tf');
        const from = box.scrollTop;
        const look = () => {
          if (Math.abs(box.scrollTop - from) < 20) return requestAnimationFrame(look);
          window.__stopped = box.scrollTop;
          document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
        };
        look();
      });
    }
    await press('k');
    await rest(450);
    const is = await stands();
    if (is.scroll !== was.scroll) return { was: was.scroll, is, steps: [...new Set((await frames()).map((f) => f[4]))] };
  }
  return null;
};
for (let i = 0; i < 12; i++) await press('j');
await rest(500);
const glide = await jump(false);
check('a row out of sight comes to the middle of our list, and not in one step', glide && [glide.is.off, glide.steps.length > 3, glide.steps.every((v, i) => !i || v < glide.steps[i - 1])], [0, true, true]);
const halfway = await jump(true);
check('the wheel stops it on the way', halfway && [halfway.is.scroll === Math.round(await page.evaluate(() => window.__stopped)), halfway.is.off !== 0], [true, true]);

// ---- through an email ----
const scrolled = () => page.evaluate(() => { const el = document.querySelector('div.nH.bkK div.Tm'); return [Math.round(el.scrollTop), el.clientHeight - 80, el.scrollHeight - el.clientHeight]; });
await press('Enter');
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'read-split');
await rest();
const paging = async (what) => {
  const [, leaf, end] = await scrolled();
  await press('Space');
  await rest();
  check(`${what}: Space goes a page down`, (await scrolled())[0], Math.min(leaf, end));
  const up = await page.evaluate(() => document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id'));
  for (let i = 0; i < 5; i++) {
    await press('Space');
    await rest(450);
  }
  check(`${what}: at the end of it Space does nothing more, and the email stays`, [(await scrolled())[0], await page.evaluate(() => document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id'))], [end, up]);
  await press('Shift+Space');
  await rest();
  check(`${what}: Shift+Space goes a page up`, (await scrolled())[0], end - leaf);
};
await paging('beside our list');
const now = await page.evaluate(() => Number(document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id').slice(9)) - 1000);
await press('j');
await upNow(now - 1);
check('the next email starts at its top', (await scrolled())[0], 0);

await open(false);
await press('Enter');
await upNow(N);
await watch();
await paging('up alone');
for (let i = 0; i < 6; i++) await press('Shift+Space');
await rest();
await press('ArrowDown');
await rest();
check('up alone, an arrow scrolls it', (await scrolled())[0], 96);
for (let i = 0; i < 3; i++) await press('ArrowDown');
await rest();
check('up alone, quick presses add up', (await scrolled())[0], 4 * 96);
await press('ArrowUp');
await rest();
check('up alone, the other arrow scrolls it back', (await scrolled())[0], 3 * 96);
await press('j');
await upNow(N - 1);
check('up alone, j goes to the next email, which starts at its top, and nothing moves', [(await scrolled())[0], await met()], [0, []]);

// ---- less motion ----
await page.emulateMedia({ reducedMotion: 'reduce' });
await open(true);
await press('Enter');
await upNow(N);
await watch();
for (const [key, n] of [['ArrowDown', N - 1], ['j', N - 2], ['k', N - 1]]) {
  await press(key);
  await upNow(n);
}
check('less motion: nothing moves, and an email is there in every frame', [await met(), (await frames()).filter(([stage, id, o]) => stage !== 'read-split' || id === null || o !== 1)], [[], []]);

report(b.errs);
await b.close();
