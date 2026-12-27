// A still picture over the email the user reads is gone within two seconds, whatever Gmail does behind it (the new
// structure: a trip, lib/core/runner.ts; how a picture gives way, lib/engine/giveWay.ts). Offline, while live round 26 was
// prepared: two emails archived, Enter, Space, z z j. The email after was up 0.55 s later, and at 3.5 s a picture came over
// it for more than 2 s: Gmail was away for the mail that was brought back. Here Gmail takes long for each mail it has not
// loaded, and the pictures in the mail come late. Every frame that is painted is looked at (e2e/lib/pane.mjs):
// - No picture stands there for more than 2 s where the server is as slow as it was seen to be, and nothing covers the
//   email in its first 3 s.
// - A server that is slower still: that one mail is waited for, and the picture is gone as soon as it is through.
// - The mail that was brought back is in Gmail's inbox in the end, with the email still up.
// SAY=1 says all that was seen.
// node e2e/v2-trip-short.mjs <extension dir>
import { asReal, film, seen } from './lib/pane.mjs';
import { check, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, report, switchTab, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const N = 24;
const MAILS = Array.from({ length: N }, (_, i) => mail(N - i, { unread: false }));
const picture = (high) => `<div class="fake-picture" data-height="${high}" style="height:${high}px;background:#cde"></div>`;
const lines = (from, to) => Array.from({ length: to - from }, (_, i) => `<p style="margin:0;height:40px">Line ${from + i}.</p>`).join('');
const TEXT = `${picture(42)}<div>${lines(1, 12)}</div>${picture(262)}<div>${lines(12, 60)}</div>${picture(300)}${lines(60, 70)}`;
const TEXTS = Object.fromEntries(MAILS.map((m) => [m.id, TEXT]));
const press = (key) => page.keyboard.press(key);
const rest = (ms) => page.waitForTimeout(ms);
const upIs = (n) => until(page, (id) => document.documentElement.getAttribute('data-tidings-stage') === 'read-split' && !document.getElementById('tidings-email-still') && document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') === id, idOf(n));
const pictured = () => until(page, () => !!document.getElementById('tidings-email-still'), null, 8000);
const inInbox = (n) => page.evaluate((id) => window.gmail.query('inbox').some((f) => f.id === id), idOf(n));

/** Two emails are archived from the bare list, the third is opened and read down, and z z j brings the two back and goes on to the fourth. `all`: how long Gmail takes for a mail it goes to by its id. */
async function hurried(all, pictures) {
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, '1');
  b.serve(await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true, page: 8, ahead: false, texts: TEXTS, pictures }));
  await page.goto(GMAIL + '#inbox');
  await toInbox(page);
  await asReal(page);
  await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, N, 30_000);
  await rest(1000);
  await page.evaluate((all) => Object.assign(window.gmail, { newAfter: [250, 300], allAfter: all }), all);
  for (let i = 0; i < 8; i++) await press('j');
  await press('e');
  await rest(200);
  await press('e');
  // (Gmail was told of both: of one it was not told yet nothing has to be brought back.)
  await until(page, (ids) => ids.every((id) => !window.gmail.query('inbox').some((f) => f.id === id)), [idOf(N - 8), idOf(N - 9)], 15_000);
  await rest(1000);
  // (What Gmail is told of by its id it has not loaded.)
  await page.evaluate(() => (window.gmail.preload.on = false, window.gmail.loaded.clear()));
  await press('Enter');
  await upIs(N - 10);
  await press('Space');
  await rest(700);
  await film(page);
  for (const key of ['z', 'z', 'j']) await press(key), await rest(60);
}
/** The pictures of an email that were seen, and for how long each, ms. */
const stood = (all) => {
  const out = [];
  for (const l of all) {
    if (!l.pane.startsWith('picture')) continue;
    const last = out.at(-1);
    if (last && l.at - last.till < 5) (last.ms = l.at + l.ms - last.at), (last.till = l.at + l.ms);
    else out.push({ at: l.at, ms: l.ms, till: l.at + l.ms, pane: l.pane });
  }
  return out;
};

for (const [what, mails, pictures, most] of [['late pictures', [250, 300], [700, 1000, 1300], 2000], ['a slow Gmail', [900, 1100], [700, 1000, 1300], 2000], ['a very slow one', [2500, 2600], [], 3300]]) {
  await hurried(mails, pictures);
  await upIs(N - 11);
  await rest(9000);
  const all = await seen(page);
  if (process.env.SAY) console.log(what, all.map((l) => `\n   ${l.at} for ${l.ms}: ${l.pane}, ${l.front} in front, cursor ${l.cursor}, Gmail at ${l.address}`).join(''));
  const up = all.find((l) => l.pane.startsWith(`email ${N - 11}`));
  const over = stood(all).filter((p) => p.at > up.at);
  console.log(`     ${what}: up at ${up.at} ms, then pictures ${over.map((p) => `at ${p.at - up.at} for ${p.ms}`).join(', ') || 'none'}`);
  check(`${what}: no picture for more than ${most / 1000} s`, over.filter((p) => p.ms > most), []);
  check(`${what}: and there was one`, over.length > 0, true);
  check(`${what}: nothing covers the email in its first 2.9 s`, over.filter((p) => p.at - up.at < 2900 && p.ms > 300), []);
  check(`${what}: in the end both are in Gmail's inbox, with the email still up`, [await inInbox(N - 8), await inInbox(N - 9), await page.evaluate(() => window.gmail.opened)], [true, true, idOf(N - 11)]);
}
report(b.errs);
await b.close();
