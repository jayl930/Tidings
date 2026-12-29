// The line the user reads in an email with pictures stays where it is on the screen, though Gmail builds the email anew
// and its pictures get their height later than the text is there (the rule and its reasons: lib/engine/line.ts,
// giveWay.ts, emailPlace.ts). Seen on real Gmail in live round 26: read down by Space twice, e e, z z, and the text
// stood 304px, then 262px too high for 0.4 to 0.5s, though the email was scrolled as far as before. Every frame that is
// painted is looked at, after its layout:
// - z z, read down and at the top; after a trip with hands off; a picture that takes longer than anybody waits; F5 on an
//   email read down; a label put on (one more line of chips).
// - The user's own hand in that time wins at once: Space, the wheel, j and the arrow.
// node e2e/v2-late-pictures.mjs <extension dir>
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false, labels: ['Work'] }));
const rest = (ms = 700) => page.waitForTimeout(ms);
const picture = (high) => `<div class="fake-picture" data-height="${high}" style="height:${high}px;background:#cde"></div>`;
const lines = (from, to) => Array.from({ length: to - from }, (_, i) => `<p style="margin:0;height:40px">Line ${from + i}.</p>`).join('');
// (3,360px: a logo, a picture above the place that is read, and one far below it.)
const TEXT = `${picture(42)}<div>${lines(1, 12)}</div>${picture(262)}<table><tr><td>${lines(12, 60)}</td></tr></table>${picture(300)}${lines(60, 70)}`;
const TEXTS = Object.fromEntries(MAILS.map((m) => [m.id, TEXT]));
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const title = (n) => MAILS.find((m) => m.id === idOf(n)).subject;
/** The first line in sight. */
const lineNow = () => page.evaluate(() => {
  const pane = document.querySelector('div.Tm:has(h2.hP)');
  const edge = pane.getBoundingClientRect().top + pane.clientTop;
  return [...pane.querySelectorAll('div.a3s p')].find((p) => p.getBoundingClientRect().bottom > edge + 1)?.textContent;
});
/** From here on, in every frame, as it is painted: which email is seen, and where this line of it stands. */
const film = (line) =>
  page.evaluate((line) => {
    const me = (window.__me = {});
    window.__film = [];
    const probe = document.documentElement.appendChild(document.createElement('div'));
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden';
    const seen = new ResizeObserver(() => {
      const still = document.getElementById('tidings-email-still');
      const from = still ?? document.querySelector('div[role="main"] h2.hP')?.closest('div.nH.bkK > div.nH');
      const its = [...(from?.querySelectorAll('div.a3s p') ?? [])].find((p) => p.textContent === line);
      window.__film.push({ still: !!still, email: from?.querySelector('h2.hP')?.textContent ?? null, top: its?.getClientRects().length ? Math.round(its.getBoundingClientRect().top) : null, down: Math.round(from?.querySelector('div.Tm')?.scrollTop ?? -1), times: window.gmail?.rebuilds.times, t: Math.round(performance.now()) });
    });
    seen.observe(probe);
    let n = 0;
    const tick = () => {
      if (window.__me !== me) return seen.disconnect(), probe.remove();
      probe.style.width = `${1 + (++n % 2)}px`;
      requestAnimationFrame(tick);
    };
    tick();
  }, line);
const seen = async (what) => {
  const all = await page.evaluate(() => ((window.__me = null), window.__film));
  const same = ({ still, email, top, times }) => JSON.stringify([still, email, top, times]);
  if (process.env.FILM) console.log(what, all.filter((f, i) => i === 0 || same(f) !== same(all[i - 1])).map((f) => JSON.stringify(f)).join('\n'));
  return all;
};
const uniq = (xs) => [...new Set(xs)];
/** Within a pixel of each other: a place is rounded. */
const one = (all) => { const tops = uniq(all.map((f) => f.top)); return tops.every((t) => t !== null) && Math.max(...tops) - Math.min(...tops) <= 1 ? 'one place' : tops; };
const down = () => page.evaluate(() => Math.round(document.querySelector('div.Tm:has(h2.hP)').scrollTop));
const pictures = (ms) => page.evaluate((ms) => void (window.gmail.rebuilds.pictures = ms), ms);
const readDown = async (times = 2) => {
  for (let i = 0; i < times; i++) await page.keyboard.press('Space'), await rest(700);
  return [await lineNow(), await down()];
};
const start = async (hash = '#inbox') => {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, split: true, quirks: { bySelf: 0 }, headAfter: 60, texts: TEXTS }));
  await page.goto(GMAIL + hash);
  await toInbox(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N);
  await rest();
};
/** The email `n` is up, with the two above it archived. */
const third = async (n) => {
  await upIs(n);
  for (const k of [n - 1, n - 2]) {
    await page.keyboard.press('e');
    await upIs(k);
    await rest(400);
  }
  await rest(1200);
};
const zz = async (ms = 300) => {
  await page.keyboard.press('z');
  await rest(ms);
  await page.keyboard.press('z');
};
const allBack = () => until(page, (n) => window.gmail.query('inbox').length === n, N, 15_000);

await start();
await page.keyboard.press('Enter');
await third(N);

// ---- e e, z z, read down ----
await pictures([140, 440]);
const [line, at] = await readDown();
const before = await page.evaluate(() => window.gmail.rebuilds.times);
await film(line);
await zz();
await rest(2500);
await allBack();
await upIs(N - 2);
const far = await seen('read down');
check('read down, z z: Gmail built the email anew, and a picture stood over it', [far.at(-1).times > before, far.some((f) => f.still), at > 1200], [true, true, true]);
check('read down, z z: the same email in every frame, and the line the user reads in one place', [uniq(far.map((f) => f.email)), one(far), await down()], [[title(N - 2)], 'one place', at]);

// ---- the same at its top ----
await page.keyboard.press('Home');
await page.evaluate(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0));
await rest(2600);
await page.keyboard.press('e');
await upIs(N - 3);
await rest(1500);
await film('Line 1.');
await page.keyboard.press('z');
await rest(2500);
const top = await seen('at the top');
check('at its top, z: the line in one place', [one(top), await down()], ['one place', 0]);

// ---- a picture that takes longer than anybody waits ----
const again = async (ms) => {
  const was = await page.evaluate(() => document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id'));
  await page.keyboard.press('e');
  // (One that is new to the tab takes Gmail up to 1.6s.)
  await until(page, (was) => !document.getElementById('tidings-email-still') && ((h) => !!h && h !== was)(document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id')), was);
  await rest(1500);
  await page.evaluate(() => (document.querySelector('div.Tm:has(h2.hP)').scrollTop = 0));
  const its = await readDown();
  await pictures(ms);
  return its;
};
const [slow, slowAt] = await again([140, 3200]);
await film(slow);
await page.keyboard.press('z');
await rest(4500);
const late = await seen('late');
check('a picture that takes 3.2s: the email is there after some 2s, with the line in its place, and there it stays', [one(late), late.filter((f) => f.still).at(-1).t - late.find((f) => f.still).t < 2800, late.at(-1).still, await down()], ['one place', true, false, slowAt]);

// ---- the user's hand in that time ----
const hands = {
  Space: [450, () => page.keyboard.press('Space'), (was, is) => is > was + 500],
  'the wheel': [900, async () => (await page.mouse.move(1000, 600), await page.mouse.wheel(0, 200)), (was, is) => is === was + 200],
  'the wheel up': [450, async () => (await page.mouse.move(1000, 600), await page.mouse.wheel(0, -200)), (was, is) => is === was - 200],
};
for (const [what, [wait, hand, right]] of Object.entries(hands)) {
  await pictures([]);
  const [its, was] = await again([300, 600]);
  await film(its);
  await page.keyboard.press('z');
  await rest(wait);
  await hand();
  await rest(3000);
  const all = await seen(`${what} ${wait}`);
  const tops = all.map((f) => f.top).filter((t) => t !== null);
  const way = what === 'the wheel up' ? 1 : -1;
  // (On its way it never turns back.)
  check(`${what}, ${wait}ms behind the z: the email goes with it at once, by as much as ever, and never back`, [right(was, await down()) || [was, await down()], tops.every((t, i) => i === 0 || (t - tops[i - 1]) * way >= -1)], [true, true]);
}
// (Beside our list the arrow goes on to the next email, as j does.)
for (const key of ['j', 'ArrowDown']) {
  await pictures([]);
  await again([300, 600]);
  await page.keyboard.press('z');
  await rest(450);
  const open = await page.evaluate(() => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id'));
  await page.keyboard.press(key);
  await until(page, (id) => !document.getElementById('tidings-email-still') && ((h) => !!h && h !== id)(document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id')), open);
  await rest(1500);
  check(`${key} in that time: the next email, at its top`, [await page.evaluate((id) => document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') !== id, open), await down()], [true, 0]);
}

// ---- gone on from an email with a picture still to come, which comes in the very moment the next email does ----
// (The browser holds the text in its place by scrolling, and tells of it a frame later: too late for whoever puts the next one at its top.)
{
  await pictures([]);
  await again([]);
  const before = await page.evaluate(() => {
    const from = document.querySelector('div[role="main"] h2.hP').getAttribute('data-thread-perm-id');
    const html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    window.__by = null;
    Object.defineProperty(Element.prototype, 'innerHTML', {
      ...html,
      set(to) {
        const pane = document.querySelector('div.Tm:has(h2.hP)');
        if (window.__by === null && pane && String(to).includes('<h2 class="hP"') && !String(to).includes(from)) {
          const was = pane.scrollTop;
          pane.querySelector('.fake-picture').style.height = '342px';
          window.__by = pane.scrollTop - was;
          Object.defineProperty(Element.prototype, 'innerHTML', html);
        }
        html.set.call(this, to);
      },
    });
    return from;
  });
  await page.keyboard.press('ArrowDown');
  await until(page, (id) => !document.getElementById('tidings-email-still') && ((h) => !!h && h !== id)(document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id')), before);
  await rest(1500);
  check('the arrow, and a picture of the email before comes in with the next one: that one is at its top', [await page.evaluate(() => window.__by !== null), await down()], [true, 0]);
  if (process.env.FILM) console.log('the browser scrolled the email before by', await page.evaluate(() => window.__by));
}

// ---- a trip, hands off ----
await start();
await page.keyboard.press('Enter');
await upIs(N);
await page.keyboard.press('j');
await third(N - 1);
await pictures([140, 440]);
const [trip, tripAt] = await readDown();
const times = await page.evaluate(() => window.gmail.rebuilds.times);
await film(trip);
await zz();
await allBack();
await rest(6000);
const away = await seen('trip');
check('j e e, z z, and hands off: the line in one place through all of it', [away.at(-1).times > times, one(away), await down()], [true, 'one place', tripAt]);

// ---- a label put on: the head is a line higher ----
await rest(1500);
const [labelled] = [await lineNow()];
await film(labelled);
await page.evaluate(() => {
  const chips = document.querySelector('div[role="main"] h2.hP').parentElement;
  chips.append(Object.assign(document.createElement('div'), { style: 'height:28px' }));
  window.gmail.rebuilds.when.label = [30, 30];
  window.gmail.rebuilds.after('label');
});
await rest(2500);
check('a label put on, 28px above the text, and the email built anew: the line in one place', one(await seen('label')), 'one place');

// ---- F5, read down ----
await page.reload();
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && !!document.querySelector('div[role="main"] h2.hP'), undefined, 30_000);
await pictures([140, 440]);
await rest(3000);
const [fresh, freshAt] = await readDown();
await film(fresh);
await page.evaluate(() => window.gmail.rebuilds.after('again'));
await rest(2500);
check('after F5, read down, and built anew: the line in one place', [one(await seen('F5')), await down()], ['one place', freshAt]);

// ---- z while the picture of a step still stands there ----
// (Another part of ours puts one up as Gmail builds the email anew after its Undo. Our own code finds the picture by its name: of two that can be the one nobody sees.)
for (const [keys, age] of [['j k', 1400], ['k j', 200]]) {
  await start();
  await page.keyboard.press('Enter');
  await upIs(N);
  for (const n of [N - 1, N - 2]) await rest(800), await page.keyboard.press('j'), await upIs(n);
  await rest(600);
  await pictures([140, 1500]);
  await page.keyboard.press('e');
  await rest(2600);
  await readDown(1);
  await page.evaluate(() => {
    const me = (window.__stills = { most: 0, since: null });
    const tick = () => {
      if (window.__stills !== me) return;
      const { length } = document.querySelectorAll('[id="tidings-email-still"]');
      me.since = length ? (me.since ?? performance.now()) : null;
      me.most = Math.max(me.most, length);
      requestAnimationFrame(tick);
    };
    tick();
  });
  for (const k of keys.split(' ')) await page.keyboard.press(k), await rest(60);
  await page.waitForFunction((age) => window.__stills.since !== null && performance.now() - window.__stills.since >= age, age);
  await page.keyboard.press('z');
  await rest(3000);
  check(`${keys}, and z as their picture has stood for ${age}ms: one picture at a time`, await page.evaluate(() => window.__stills.most), 1);
}

report(b.errs);
await b.close();
