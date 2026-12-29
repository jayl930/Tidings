// The place the user reads at in an email while Gmail builds that email anew under their eyes (the
// rule and its reasons: lib/engine/emailPlace.ts, its cases in emailPlace.test.ts). Seen on real Gmail in live round 23:
// 200px down in an email, z z for two others, and it was at its top for good. Every frame that is painted is looked at,
// after its layout:
// - z z with an email up, the first of them told Gmail by its own Undo, which has it build the email anew 160 to 340ms
//   later, the second on a trip, after which it builds it anew once more: the text stands in one place all along. By its
//   own Undo the email is without any text for a frame, and too short for its place for another (live round 24): a
//   picture stands over it then (lib/engine/rebuilt.ts).
// - Whatever else has Gmail do so, with the text gone for a moment too: no frame shows the text at another place. Also
//   where it is only hidden for a moment, and where Gmail's script scrolls it to its top: by these the browser is asked
//   which of its words comes before the paint.
// - A reply that comes in moves nothing. The wheel wins at once. So does a Space right before the z, or right behind it.
// node e2e/v2-rebuilt.mjs <extension dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const DOWN = 300;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, labels: ['Work'] }));
const rest = (ms = 700) => page.waitForTimeout(ms);
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
/** From here on, in every frame, as it is painted: which email is seen, where its text stands, how far down it is. */
const film = () =>
  page.evaluate(() => {
    const me = (window.__me = {});
    window.__film = [];
    const probe = document.documentElement.appendChild(document.createElement('div'));
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden';
    const seen = new ResizeObserver(() => {
      const still = document.getElementById('tidings-email-still');
      const from = still ?? document.querySelector('div[role="main"] h2.hP')?.closest('div.nH.bkK > div.nH');
      const text = from?.querySelector('div.a3s');
      window.__film.push({ still: !!still, email: from?.querySelector('h2.hP')?.textContent ?? null, top: text?.getClientRects().length ? Math.round(text.getBoundingClientRect().top + parseFloat(getComputedStyle(text).paddingTop)) : null, down: Math.round(from?.querySelector('div.Tm')?.scrollTop ?? -1), times: window.gmail.rebuilds.times });
    });
    seen.observe(probe);
    let n = 0;
    const tick = () => {
      if (window.__me !== me) return seen.disconnect(), probe.remove();
      probe.style.width = `${1 + (++n % 2)}px`;
      requestAnimationFrame(tick);
    };
    tick();
  });
const seen = () => page.evaluate(() => ((window.__me = null), window.__film));
const uniq = (xs) => [...new Set(xs)];
const down = () => page.evaluate(() => document.querySelector('div.Tm:has(h2.hP)').scrollTop);
const title = (n) => MAILS.find((m) => m.id === idOf(n)).subject;

b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 }, headAfter: 60 }));
await page.goto(GMAIL + '#inbox');
await toInbox(page);
await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
await rest();

// ---- e e, z z, with the third email up ----
await page.keyboard.press('Enter');
await upIs(N);
for (const n of [N - 1, N - 2]) {
  await page.keyboard.press('e');
  await upIs(n);
  await rest();
}
await page.mouse.move(1000, 600);
await page.mouse.wheel(0, DOWN);
await until(page, (to) => document.querySelector('div.Tm:has(h2.hP)').scrollTop === to, DOWN);
await rest(300);
const before = await page.evaluate(() => window.gmail.rebuilds.times);
await film();
await page.keyboard.press('z');
await rest(500);
const once = await page.evaluate(() => window.gmail.rebuilds.times);
await page.keyboard.press('z');
await until(page, (n) => window.gmail.query('inbox').length === n, N, 15_000);
await upIs(N - 2);
await rest(600);
const frames = await seen();
if (process.env.FILM) console.log(JSON.stringify(frames.filter((f, i) => JSON.stringify(f) !== JSON.stringify(frames[i - 1]))));
check("Gmail built the email anew after its own Undo, and after the trip", [once - before, frames.at(-1).times > once, frames.some((f) => f.still)], [1, true, true]);
check('z z: the same email in every frame, and its text in one place', [uniq(frames.map((f) => f.email)), uniq(frames.map((f) => f.top)).length], [[title(N - 2)], 1]);
check('z z: as far down as it was read', await down(), DOWN);

// (As on real Gmail: only what the text's place hangs on can tell of its size.)
check('the one child of what scrolls is shorter than the email', await page.evaluate(() => ((el) => [el.children.length, el.scrollHeight - el.firstElementChild.getBoundingClientRect().height > 500])(document.querySelector('div.Tm:has(h2.hP)'))), [1, true]);

// ---- whatever else ----
await rest(1200);
const top = frames.at(-1).top;
const ways = {
  'a label, in one go': () => ((window.gmail.rebuilds.when.label = [30, 30]), window.gmail.rebuilds.after('label')),
  'a star, the text gone for 40ms': () => ((window.gmail.rebuilds.gone = 40), (window.gmail.rebuilds.when.star = [30, 30]), window.gmail.rebuilds.after('star')),
  'marked as read, the text gone for 400ms': () => ((window.gmail.rebuilds.gone = 400), (window.gmail.rebuilds.when.read = [30, 30]), window.gmail.rebuilds.after('read')),
  'in a frame, right before it is painted': () => {
    window.gmail.rebuilds.gone = 0;
    requestAnimationFrame(() => {
      const part = document.querySelector('div[role="main"] div.h7');
      const parent = part.parentElement;
      part.remove();
      void parent.offsetHeight;
      parent.append(part.cloneNode(true));
    });
  },
  'only hidden for 40ms': () => {
    const part = document.querySelector('div[role="main"] div.h7');
    part.style.display = 'none';
    setTimeout(() => (part.style.display = ''), 40);
  },
  'hidden for 40ms by a style sheet: nothing in the email is written to, the layout alone is another': () => {
    const st = document.head.appendChild(document.createElement('style'));
    st.textContent = 'div[role="main"] div.h7 { display: none; }';
    setTimeout(() => st.remove(), 40);
  },
};
for (const [what, way] of Object.entries(ways)) {
  await film();
  await page.evaluate(`(${way})()`);
  await rest(800);
  const all = await seen();
  check(`${what}: no frame has the text at another place`, [uniq(all.map((f) => f.top).filter((t) => t !== null)), await down()], [[top], DOWN]);
  await rest(1100);
}

// ---- Gmail's script scrolls it to its top, right after it built it ----
await film();
await page.evaluate(() => {
  window.gmail.rebuilds.after('label');
  setTimeout(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0), 90);
});
await rest(800);
check('scrolled to its top by a script behind that: not one frame', uniq((await seen()).map((f) => f.top)), [top]);
await rest(1100);

// ---- a reply comes in ----
await film();
await page.evaluate((id) => ((window.gmail.rebuilds.grows = 50), window.gmail.bump(id)), idOf(N - 2));
await until(page, () => document.querySelectorAll('div[role="main"] div.adn').length === 2);
await rest(400);
check('a reply at the end moves nothing', uniq((await seen()).map((f) => f.top)), [top]);

// ---- at its top ----
await rest(1100);
await page.mouse.wheel(0, -DOWN);
await until(page, () => document.querySelector('div.Tm:has(h2.hP)').scrollTop === 0);
await rest(300);
// (No Undo is pressed here, so no picture is there for it: the text comes back in one go.)
await page.evaluate(() => (window.gmail.rebuilds.undone = { gone: 0, short: 0 }));
await film();
await page.evaluate(() => window.gmail.rebuilds.after('undo'));
await rest(1200);
check('at the top the text stands in one place as well, though what is above it comes later', [uniq((await seen()).map((f) => f.top)), await page.evaluate(() => document.querySelector('div[role="main"] div.a3s').style.paddingTop)], [[top + DOWN], '']);
await page.mouse.wheel(0, DOWN);
await until(page, (to) => document.querySelector('div.Tm:has(h2.hP)').scrollTop === to, DOWN);
await rest(300);

// ---- one z, at the top of the next email ----
await page.evaluate(() => (window.gmail.rebuilds.undone = { gone: 20, short: 17 }));
await page.keyboard.press('e');
await upIs(N - 3);
await rest(1200);
await film();
await page.keyboard.press('z');
await rest(900);
const one = await seen();
check('z at the top: Gmail builds the email anew, and there is a picture for as long as that takes, and no longer', [one.at(-1).times - one[0].times, uniq(one.map((f) => f.still)).length, one.at(-1).still], [1, 2, false]);
check('z at the top: the same email in every frame, and its text in one place', [uniq(one.map((f) => f.email)), uniq(one.map((f) => f.top)).length], [[title(N - 3)], 1]);
await page.mouse.wheel(0, DOWN);
await until(page, (to) => document.querySelector('div.Tm:has(h2.hP)').scrollTop === to, DOWN);
await rest(300);

// ---- Space and z at a quick pace ----
// (The way down of a Space takes the browser some 0.3 to 0.5s, and Gmail builds the email anew in the middle of that or right behind it.)
const paced = async (keys) => {
  await page.keyboard.press('e');
  await rest(1500);
  await page.evaluate(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0));
  await rest(1200);
  const times = await page.evaluate(() => window.gmail.rebuilds.times);
  for (const [key, ms] of keys) await page.keyboard.press(key), await rest(ms);
  await rest(1500);
  const at = await down();
  return [(await page.evaluate(() => window.gmail.rebuilds.times)) - times, at > 300 ? 'a page down' : at];
};
for (const [what, keys] of [
  ['Space, and z 0.6s later', [['Space', 600], ['z', 0]]],
  ['Space, and z 0.05s later', [['Space', 50], ['z', 0]]],
  ['z, and Space 0.05s later', [['z', 50], ['Space', 0]]],
]) check(`${what}: the email is a page down, though Gmail builds it anew`, await paced(keys), [1, 'a page down']);
await page.evaluate((to) => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = to), DOWN);
await rest(1200);

// ---- the wheel wins ----
await page.evaluate(() => window.gmail.rebuilds.after('label'));
await rest(120);
await page.mouse.wheel(0, 200);
await until(page, (to) => document.querySelector('div.Tm:has(h2.hP)').scrollTop === to, DOWN + 200);
await rest(600);
check('the wheel right after it: the email goes with it, and stays there', await down(), DOWN + 200);

// ---- z in the very step in which the next email comes up ----
// (That one is still on its way in then: a motion of ours, and no sign that Gmail has built it anew.)
b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 } }));
await page.goto(GMAIL + '#inbox');
await toInbox(page);
await page.keyboard.press('Enter');
await upIs(N);
await rest(1200);
const blank = [];
for (let i = 0; i < 6; i++) {
  await film();
  await page.evaluate(() => {
    const up = () => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id');
    const was = up();
    const comes = new MutationObserver(() => {
      if (!up() || up() === was || !document.querySelector('div[role="main"] div.a3s')?.getClientRects().length) return;
      comes.disconnect();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, bubbles: true, cancelable: true }));
    });
    comes.observe(document.body, { childList: true, subtree: true });
  });
  await page.keyboard.press('e');
  await rest(1800);
  blank.push((await seen()).filter((f) => f.top === null).length);
}
check('z as the next email comes up: no frame without a text, six times', blank, [0, 0, 0, 0, 0, 0]);

report(b.errs);
await b.close();
