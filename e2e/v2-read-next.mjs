// Reading one email after the other by the keys, as it is painted (on Gmail's page as it was seen
// live: e2e/lib/v2.mjs). The rules are in lib/screen/reading.ts, their scenes in reading.test.ts. Here:
// - Down and up beside our list: the cursor glides to its new row, and once the next email can be read the one that is up
//   goes out as the next one rises in, its subject and its messages as one, each at the approved place at every moment, and as
//   strong (its numbers: lib/engine/emailMotion.ts). Until then the one before stays, in full, and at 40% where that takes
//   long. The motions are read at the same moments however fast the machine is: each is halted in the frame it begins
//   in, looked at moment by moment, and let go on.
// - Half way, the colour of the cursor is painted there and nowhere else, behind the rows, on one line and in cards.
// - A step has the browser work out the style of the rows it is about, not of every row of our list.
// - The next email stands, once it is in, where it stands when it is opened from the list.
// - A run of quick steps, and a key held down: an email is on show in every frame that was painted, in its place: the
//   one before, until the one the keys rest on is there and rises in. Of the unread ones only the first of the run and the last come up, and what was passed by is unread in Gmail.
// - On a page as busy as the real one, where the text of an email comes 100ms after its head and in a frame that takes
//   120ms: no frame without an email in it, at any pace. (It was empty at every step, live 2026-12-29.)
// - A step past the last row in sight, or the first: our list goes on by that row alone, in the frame the cursor does.
// - Space and Shift+Space page the email, the arrows scroll one that is up alone, the next one starts at its top.
// - Nothing of it moves for a user who asked for less motion.
// node e2e/v2-read-next.mjs <extension dir>
import { decodePng, record } from './lib/frames.mjs';
import { keeper } from './lib/pictures.mjs';
import { ACCOUNT, check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

/** A picture of a step that is not as it should be is kept in the folder the script is given. */
const save = keeper(process.argv[4] ?? '.');
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
const N = 40;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { subject: i % 2 ? 'Short' : 'A subject with enough words in it that it goes on for more than one line in any window we look at here' }));
/** The text of an email has a colour of its own, to be found in the pictures. */
const TEXT = [250, 120, 0];
/** And so has the cursor of our list. */
const CURSOR = [0, 200, 90];
const press = (key) => page.keyboard.press(key);
const rest = (ms = 700) => page.waitForTimeout(ms);
/** The inbox, or with `cards` ([name, the numbers of its conversations]...) Home: each card is a section for the label of its name. */
async function open(split, cards = null) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  if (cards) await b.keep('settings:' + ACCOUNT, { home: cards.map(([name]) => ({ id: name, name, query: `label:${name.toLowerCase()} in:inbox` })) });
  const mails = cards ? cards.flatMap(([name, ns]) => ns.map((n) => mail(n, { labels: [name] }))) : MAILS;
  b.serve(await fakeGmail({ mails, quirks: { bySelf: 0 }, split }, `div.a3s { background: rgb(${TEXT}); } #tidings-list * { --tidings-row-cursor: rgb(${CURSOR}) !important; } #tidings-list tr.btb { outline: none !important; }`));
  await page.goto(GMAIL + '#inbox');
  if (cards) await until(page, (n) => document.querySelectorAll('.tidings-card').length === n, cards.length);
  else await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, mails.length);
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
/** From here on each motion of the subject, the email and the cursor is read at these parts of its time as it begins. Every frame is looked at too: the email that is up, how much of it, how far from its place. */
const watch = () =>
  page.evaluate((moments) => {
    window.__met = [];
    window.__frames = [];
    window.__watch = (window.__watch ?? 0) + 1;
    const mine = window.__watch;
    const done = new WeakSet(document.getAnimations());
    const name = (el) => (el.matches('div.ha') ? 'subject' : el.matches('div.bh') ? 'email' : el.parentElement?.matches('.tidings-cursor-layer') ? 'cursor' : null);
    const down = (el) => {
      const s = getComputedStyle(el);
      return Math.round(((parseFloat(s.translate.split(' ')[1]) || 0) + (s.transform === 'none' ? 0 : new DOMMatrixReadOnly(s.transform).m42)) * 100) / 100;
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
      const email = document.querySelector('div.nH.bkK div.Tm div.bh');
      const up = document.querySelector('div[role="main"] h2.hP');
      window.__frames.push([document.documentElement.getAttribute('data-tidings-stage'), up?.getAttribute('data-thread-perm-id') ?? null, email ? +getComputedStyle(email).opacity : null, email ? down(email) : null, Math.round(document.querySelector('#tidings-list .tf').scrollTop), performance.now()]);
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
// As it was approved: the email goes with 'ease-in', the next one and the cursor come with its own curve.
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
/** `seen`: so much of it was there. */
const leaves = (way, seen = 1) => (m) => [seen * (1 - GOES(m)), -way * 10 * GOES(m)];
const pales = (m) => [1 - 0.6 * EASE_OUT(m), 0];
const rises = (way) => (m) => [COMES(m), way * 18 * (1 - COMES(m))];
const step = (way) => [['cursor', 150, (m) => [1, -way * 80 * (1 - COMES(m))]], ['subject', 110, leaves(way)], ['email', 110, leaves(way)], ['subject', 220, rises(way)], ['email', 220, rises(way)]];
/** The same where the next email takes longer than the one before stays in full. */
const slow = (way) => [step(way)[0], ['subject', 150, pales], ['email', 150, pales], ['subject', 110, leaves(way, 0.4)], ['email', 110, leaves(way, 0.4)], ...step(way).slice(3)];
/** So long Gmail takes for the next email, ms. */
const takes = (ms) => page.evaluate((ms) => Object.assign(window.gmail, { newAfter: [ms, ms], againAfter: ms }), ms);

// ---- one step at a time ----
await open(true);
await press('Enter');
await upNow(N);
await takes(60);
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
await takes(900);
await press('k');
await upNow(N);
motions('k, and Gmail takes long', await met(), slow(-1));
check('an email with a subject as long stands in the same place, though the one before was laid out another way', await places(), long);
await press('k');
await rest();
/** There and back, each half with the curve. */
const gives = (m) => [1, 10 * EASE_OUT_AND_BACK(m)];
const EASE_OUT_AND_BACK = (m) => { const p = EASE_OUT(m); return p < 0.5 ? p * 2 : 2 - p * 2; };
motions('up from the first email', await met(), [['subject', 260, gives], ['email', 260, gives]]);
await press('u');
await until(page, () => /^list/.test(document.documentElement.getAttribute('data-tidings-stage')));
await rest();
await press('Enter');
await upNow(N);
check('it stands where it stands when it is opened from the list', await places(), long);
check('nothing of a motion is left on the page', await page.evaluate(() => [document.querySelectorAll('.tidings-cursor-layer').length, document.querySelectorAll('.tidings-cursor-glides').length]), [0, 0]);

// ---- what a step costs the browser ----
/** How many rows (ours, and Gmail's own behind them) the browser works out the style of while `does` is done. */
async function rowsStyled(does) {
  const cdp = await b.ctx.newCDPSession(page);
  const rows = new Set();
  cdp.on('Tracing.dataCollected', ({ value }) => {
    for (const e of value) if (e.name === 'StyleRecalcInvalidationTracking' && /^TR\b/.test(e.args?.data?.nodeName ?? '')) rows.add(e.args.data.nodeId);
  });
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { categories: 'disabled-by-default-devtools.timeline.invalidationTracking', transferMode: 'ReportEvents' });
  await does();
  await cdp.send('Tracing.end');
  await done;
  await cdp.detach();
  return rows.size;
}
// (The mark of the cursor's glide is on the frame of our list: a rule under it that is told by what every row is has all of them
// styled anew as it comes and as it goes, all 40 here. The row left, the row gone to, and what Gmail draws anew of its own.)
const styled = await rowsStyled(async () => {
  await press('j');
  await upNow(N - 1);
});
check('a step has the style of the rows it is about worked out, not of every row', styled > 0 && styled < N / 4 ? 'a few' : `${styled} of ${N}`, 'a few');
await press('k');
await upNow(N);

// ---- quick steps ----
await page.evaluate(() => Object.assign(window.gmail, { newAfter: null, againAfter: undefined }));
const rec = await record(page);
/** Whether a picture has the text of an email in it where the reader stands: in full strength, or down to the 40% of one that is on its way out, on white. */
const hasText = (png, least = 0.38) => {
  const y = Math.round(png.height * 0.7);
  const x = Math.round(png.width * 0.8);
  const i = (y * png.width + x) * png.channels;
  const seen = (255 - png.data[i + 2]) / (255 - TEXT[2]);
  return seen > least && TEXT.every((v, k) => Math.abs(png.data[i + k] - (255 - seen * (255 - v))) <= 5);
};
/**
 * The pane is not empty in this frame. The one that is pale goes out from 40%, and on a busy machine the next one is drawn a
 * frame or two after that began: 38.5% is left of it alone after 17 ms, 34.7% after 33, and 29% after three frames. An empty one has 0%.
 */
const seesOne = (png) => hasText(png, 0.25);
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
  check(`${what}: of the unread emails only the first and the last of the run come up`, ids, passed);
  check(`${what}: an email is up beside our list in every frame`, all.filter(([stage, id]) => stage !== 'read-split' || id === null), []);
  check(`${what}: and in every frame the browser painted`, pictures.filter((p) => !seesOne(p)).length, 0);
  check(`${what}: the email before goes pale, once, and goes out as the last one rises in`, moved.map((m) => `${m.who} ${m.ms}`), [...cursor, ...[150, 110, 220].flatMap((ms) => [`subject ${ms}`, `email ${ms}`])]);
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
// (The second one was read above: Gmail is asked for that at once, and nothing is marked by it.)
await run('seven steps, 60ms apart', N - 7, [N, N - 2, N - 7], ['cursor 150', 'cursor 100']);
await marked(N - 7);
/** Of the emails around that run: unread in Gmail, and on our list. */
const around = (n) => n > N - 9 && n < N - 2;
check('what was passed by is unread in Gmail, and so it is on our list', [(await unreadIn()).filter(around), (await page.evaluate(() => [...document.querySelectorAll('#tidings-list [data-tidings-row].zE')].map((r) => Number(r.getAttribute('data-tidings-row').slice(9)) - 1000))).filter(around)], [[37, 36, 35, 34, 32], [37, 36, 35, 34, 32]]);

// The text of an email comes later than its head, and Gmail holds the page up as it lays it out.
await page.evaluate(() => {
  Object.assign(window.gmail, { newAfter: [40, 40], againAfter: 40, textAfter: 100 });
  const had = new WeakSet();
  window.__busy = 0;
  window.__held = new MutationObserver((all) => {
    if (!all.some(({ target: el }) => el.matches?.('div.adn') && !el.closest('[id^="tidings-email-still"]') && el.style.display === '' && !had.has(el) && had.add(el))) return;
    window.__busy++;
    for (const till = performance.now() + 120; performance.now() < till; );
  });
  window.__held.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
});
for (const pace of [600, 350, 200]) {
  rec.cut();
  for (const key of ['k', 'k', 'k', 'j', 'j', 'j']) {
    await press(key);
    await rest(pace);
  }
  await upNow(N - 7);
  await rec.now();
  const painted = rec.cut();
  check(`text that comes late, on a page that is held up, one step every ${pace} ms: an email is seen in every frame`, [painted.filter((p) => !seesOne(p)).length, painted.length > 10], [0, true]);
}
check('(the page was held up at each of them)', await page.evaluate(() => window.__busy) >= 12, true);
await page.evaluate(() => {
  window.__held.disconnect();
  Object.assign(window.gmail, { newAfter: null, againAfter: undefined, textAfter: 0 });
});

// The next email comes as the one before is going pale, which it begins after 450 ms: that goes out from how it is
// drawn. (It dropped to 40% in one frame, at every e, live 2026-12-29.) By the time between two frames, as not every one is handed on.
const inkOf = (png) => (255 - png.data[(Math.round(png.height * 0.7) * png.width + Math.round(png.width * 0.8)) * png.channels + 2]) / 255;
for (const [i, ms] of [440, 460, 480, 500].entries()) {
  await takes(ms);
  await rec.now();
  rec.cut();
  await press(i % 2 ? 'j' : 'k');
  await upNow(i % 2 ? N - 7 : N - 6);
  await rec.now();
  const drawn = rec.cut();
  const drops = drawn.slice(1).map((png, k) => Math.round(((inkOf(drawn[k]) - inkOf(png)) / Math.max(png.at - drawn[k].at, 16)) * 1000) / 10);
  check(`the next email after ${ms} ms: what is seen of the two never drops at once, % in a ms`, [drops.filter((d) => d > 1.3), drawn.length > 5], [[], true]);
}
await page.evaluate(() => Object.assign(window.gmail, { newAfter: null, againAfter: undefined }));

// A key held down: the first press goes at once, and comes up before the keyboard begins to repeat it.
await page.keyboard.down('j');
await upNow(N - 8);
// (Left before Gmail has marked it, that one stays unread in this stand-in, and is not what is asked about here.)
await marked(N - 8);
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
/** Every place our list was painted at, and the cursor's row in it, over so many steps with a key: [how far it is scrolled, whether the row is in sight whole]. */
const stepped = async (key, times) => {
  await page.evaluate(() => {
    window.__stood = [];
    const box = document.querySelector('#tidings-list .tf');
    const look = () => {
      const [s, r] = [box, document.querySelector('#tidings-list [data-tidings-row].btb')].map((el) => el.getBoundingClientRect());
      window.__stood.push([Math.round(box.scrollTop), r.top >= s.top - 1 && r.bottom <= s.top + box.clientHeight + 1]);
      window.__looks = requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 0; i < times; i++) {
    await press(key);
    await rest(60);
  }
  return page.evaluate(() => (cancelAnimationFrame(window.__looks), window.__stood));
};
for (const [key, way] of [['j', 1], ['k', -1]]) {
  const stood = await stepped(key, N);
  const places = stood.map(([v]) => v).filter((v, i, all) => !i || v !== all[i - 1]);
  const by = places.slice(1).map((v, i) => v - places[i]);
  // (The first of them, and the one at the end of the list, can be less than a row.)
  check(`${key} past the last row in sight: our list goes on by that row alone, and it is in sight in every frame`, [by.length > 5, by.filter((d) => d * way <= 0 || d * way > 40), stood.filter(([, whole]) => !whole).length], [true, [], 0]);
}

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

// ---- the cursor on its way, as it is painted ----
/** A step, and the cursor held where it is 25ms later: whether a picture has its colour there, all of it, and nowhere else in our list. */
const onItsWay = async (key) => {
  await page.evaluate(() => {
    window.__held = null;
    const look = () => {
      const run = document.querySelector('.tidings-cursor-layer > div')?.getAnimations()[0];
      if (!run) return requestAnimationFrame(look);
      run.pause();
      run.currentTime = 25;
      window.__held = run;
    };
    look();
  });
  const rows = () => page.evaluate(() => { const r = document.querySelector('#tidings-list .btb').getBoundingClientRect(); return [r.top, r.bottom]; });
  const was = await rows();
  await press(key);
  await until(page, () => !!window.__held);
  await rest();
  const is = await rows();
  const png = decodePng(await page.screenshot());
  const at = await page.evaluate(() => { const [r, s] = [window.__held.effect.target, document.querySelector('#tidings-list .tf')].map((el) => el.getBoundingClientRect()); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, from: s.top, to: s.bottom }; });
  await page.evaluate(() => window.__held.play());
  await rest();
  // (Letters stand in front of it, a long subject over most of its width, and its corners are round. A line of the picture has it where a tenth of the row's width does: beside it there is none of that colour at all.)
  const [from, to] = [Math.ceil(at.left) + 14, Math.floor(at.right) - 14];
  const has = (y) => {
    let n = 0;
    for (let x = from; x < to; x++) if (CURSOR.every((v, k) => Math.abs(png.data[(y * png.width + x) * png.channels + k] - v) <= 3)) n++;
    return n > (to - from) / 10;
  };
  const seen = [];
  for (let y = Math.ceil(at.from); y < at.to; y++) if (has(y)) seen.push(y);
  const whole = seen.length === seen.at(-1) - seen[0] + 1 && Math.abs(seen[0] - at.top) <= 1.5 && Math.abs(at.bottom - 1 - seen.at(-1)) <= 1.5;
  const between = Math.min(was[0], is[0]) + 5 < at.top && at.bottom < Math.max(was[1], is[1]) - 5;
  if (whole && between) return 'there, whole, and nowhere else';
  save(`v2-read-next cursor ${key}`, png);
  return { seen: [seen[0], seen.at(-1), seen.length], at, was, is };
};
await open(true);
await press('Enter');
await upNow(N);
for (const key of ['ArrowDown', 'k']) check(`${key}, the cursor on its way`, await onItsWay(key), 'there, whole, and nowhere else');
await open(true, [['First', [6, 5]], ['Second', [4, 3, 2, 1]]]);
await press('Enter');
await upNow(6);
for (const key of ['ArrowDown', 'j', 'ArrowUp']) check(`in cards, ${key}, the cursor on its way`, await onItsWay(key), 'there, whole, and nowhere else');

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
