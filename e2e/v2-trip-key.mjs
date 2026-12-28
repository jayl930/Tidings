// A user who reads on while Gmail is away from the email that is up (a trip, lib/core/runner.ts and
// lib/screen/stay.ts), with the times real Gmail takes. Live round 23: after j, e and a click the place of the email was
// empty for 0.75 to 1.35 s, once the email of before stood in it with the cursor on the next, and no sooner was the next
// one there than a picture covered it again. Every frame that is painted is looked at (e2e/lib/pane.mjs), for a key right
// after the picture came (Gmail is on its way to its list) and for one when Gmail is at the first of the two:
// - What stands there is the email they left, pale after 300ms, and then the next one: no empty place, and not the old one
//   as it was for longer than that.
// - Nothing covers the next one for its first seconds. After that Gmail is told the rest, in one go.
// - Both that were brought back are in Gmail's inbox in the end.
// - A link in the picture of the email opens, and the picture stays as long as the button of the mouse is down on it.
// SAY=1 says all that was seen.
// node e2e/v2-trip-key.mjs <extension dir>
import { asReal, film, seen } from './lib/pane.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, toInbox, until } from './lib/v2.mjs';

/** So long the email of before stays in full (LONG_MS in lib/screen/reading.ts), and three frames to see it go pale, ms. */
const FULL_MS = 300 + 50;
const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 20;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const press = (key) => page.keyboard.press(key);
const rest = (ms) => page.waitForTimeout(ms);
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const both = () => until(page, ([a, c]) => [a, c].every((id) => window.gmail.query('inbox').some((f) => f.id === id)), [idOf(N), idOf(N - 1)], 15_000);
const pictured = () => until(page, () => !!document.getElementById('tidings-email-still'));
const click = async (n) => {
  const r = await page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"]`).boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
};

/** The third email is up, the first two were archived from the bare list and are back in ours. Gmail's own Undo did one of them, and the other has it leave the email. */
async function away(then = async () => {}) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await asReal(page);
  await rest(1000);
  await press('e');
  await rest(250);
  await press('e');
  await rest(1200);
  await press('Enter');
  await upIs(N - 2);
  await rest(3000);
  await press('z');
  await rest(220);
  await press('z');
  // (Gmail has built the email anew for its own Undo by then.)
  await rest(500);
  await then();
  await pictured();
}

for (const [what, go] of [['j', () => press('j')], ['e', () => press('e')], ['a click', () => click(N - 3)]]) {
  for (const after of [15, 400]) {
    await away();
    await rest(after);
    await film(page);
    await go();
    await upIs(N - 3);
    await rest(2500);
    const all = await seen(page);
    const name = `${what}, ${after} ms after the picture came`;
    if (process.env.SAY) console.log(name, all.map((l) => `\n   ${l.at} for ${l.ms}: ${l.pane}, ${l.front} in front, cursor ${l.cursor}, Gmail at ${l.address}`).join(''));
    // (The key itself takes a frame or two.)
    const then = all.filter((l) => l.cursor === N - 3);
    check(`${name}: the place of the email is never empty`, then.filter((l) => l.front === 'nothing' && l.frames > 2), []);
    // (As long as a user would bear, in all: `empty` in e2e/live/keys.js. Where one or two frames took longer and the page was not at work, the
    // machine stood still: 473 ms once on GitHub's, 2026-12-27, where six of these side by side on another one took 17 at most.)
    const waits = then.filter((l) => l.pane.endsWith('about to come in'));
    const begins = waits.reduce((ms, l) => ms + (l.frames > 2 ? l.ms : Math.min(l.ms, l.frames * 17 + l.busy)), 0);
    check(`${name}: it begins to come in at once`, begins < 100 ? 'yes' : waits, 'yes');
    check(`${name}: the email of before is not there as if it were the next one for longer than it may`, then.filter((l) => (l.pane === `email ${N - 2}` || l.pane === `picture ${N - 2}`) && l.ms - l.busy > FULL_MS), []);
    const up = then.find((l) => l.pane.startsWith(`email ${N - 3}`));
    check(`${name}: nothing covers the next one`, then.filter((l) => l.at > up.at && l.pane.startsWith('picture')), []);
    check(`${name}: it is there within 1.4 s`, up.at < 1400 ? 'yes' : up.at, 'yes');
    await both();
    if (what === 'e') await until(page, (id) => !window.gmail.query('inbox').some((f) => f.id === id), idOf(N - 2), 15_000);
    check(`${name}: in the end both are in Gmail's inbox`, await page.evaluate(() => window.gmail.query('inbox').length), what === 'e' ? N - 1 : N);
  }
}

// ---- the picture is one the user can do something with ----
const LINK = '<p style="margin: 40px"><span id="words">Some words to select</span></p><p style="margin: 40px"><a href="https://mail.google.com/elsewhere" target="_blank">A page</a></p>';
/** The middle of this part of the email's text, before it is a picture. */
const middle = async (what) => {
  const r = await page.locator(`div[role="main"] div.a3s ${what}`).first().boundingBox();
  return [r.x + r.width / 2, r.y + r.height / 2];
};
const still = () => page.evaluate(() => !!document.getElementById('tidings-email-still'));

let at;
const place = (what) => async () => {
  await page.evaluate((html) => (document.querySelector('div[role="main"] div.a3s').innerHTML = html), LINK);
  at = await middle(what);
  await page.mouse.move(at[0], at[1]);
};
await away(place('span'));
await page.mouse.down();
await rest(700);
check('the email is back, and its picture stays while the button of the mouse is down on it', [await page.evaluate(() => window.gmail.opened), await still()], [idOf(N - 2), true]);
await page.mouse.up();
await until(page, () => !document.getElementById('tidings-email-still'));
await upIs(N - 2);

await away(place('a'));
const [other] = await Promise.all([b.ctx.waitForEvent('page', { timeout: 5000 }), page.mouse.click(at[0], at[1])]);
check('a link in it opens in a tab of its own', other.url(), ELSEWHERE);
await other.close();
await upIs(N - 2);

report(b.errs);
await b.close();
